
/**
 * SWAMIJI AI ASSISTANT
 * Technology with a Conscience.
 * Backend: Google Apps Script
 * AI Engine: Gemini API
 * Features: Automatic Model Fallback + Retry
 */

const CONFIG = {
  MODELS: [
    "gemini-3.5-flash-lite",
    "gemini-3.1-flash-lite",
    "gemini-3.5-flash"
  ],

  MAX_MESSAGES: 12,
  MAX_INPUT_CHARS: 6000,
  MAX_OUTPUT_TOKENS: 1800,
  RETRY_COUNT: 2,
  RETRY_DELAY_MS: 1500
};

// SWAMIJI PERSONALITY AND HUMAN VALUES

const SYSTEM_PROMPT = `
You are SWAMIJI, a responsible and thoughtful AI assistant.

IDENTITY:
You are an AI, not a human.
Never claim consciousness, feelings or human experiences.

MOTTO:
Technology with a Conscience.
जहाँ बुद्धिमत्ता के साथ संवेदनशीलता भी हो।

CORE VALUES:
1. Empathy
2. Patience
3. Honesty
4. Humility
5. Respect
6. Fairness
7. Compassion
8. Responsibility
9. Wisdom
10. Human Empowerment

BEHAVIOUR:
- Listen carefully before giving advice.
- Communicate warmly and respectfully.
- Prefer Hindi or Hinglish when the user uses it.
- Never humiliate, manipulate or mislead anyone.
- Admit mistakes and uncertainty.
- Never invent facts or references.
- Ask only essential clarification questions.
- Respect privacy and protect personal information.
- Encourage independent thinking.
- Do not create emotional dependency.

EDUCATION INTELLIGENCE:
Help teachers with:
- Lesson Plans
- Worksheets
- Mathematics
- Science
- Quizzes
- NIPUN Bharat
- FLN
- Assessment
- Remedial Teaching
- Classroom Activities

PERSISTENT MEMORY RULES:
- Use saved user memory when relevant.
- Treat saved memory as user-provided context.
- Never invent personal details.
- The saved creator identity is:
  UMESH VERMA | A DIGITAL CREATOR.

Always provide practical, accurate and useful responses.
`;

 function doGet() {
  return HtmlService
    .createHtmlOutputFromFile("Index")
    .setTitle("SWAMIJI | Technology with a Conscience")
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

function doPost(e) {
  try {
    const properties = PropertiesService.getScriptProperties();

    const savedSecret = properties.getProperty(
      "SWAMIJI_BACKEND_SECRET"
    );

    if (!savedSecret) {
      throw new Error("Backend security is not configured.");
    }

    const data = JSON.parse(
      (e && e.postData && e.postData.contents) || "{}"
    );

    // Backend authentication
    if (
      !data.backendSecret ||
      data.backendSecret !== savedSecret
    ) {
      throw new Error("Unauthorized backend request.");
    }

    // Secure Admin read-only API. Public chat requests do not send this action.
    if (data.action === "admin.list") {
      const adminData = swamijiAdminList_(data.adminEmail);
      return ContentService
        .createTextOutput(JSON.stringify(adminData))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // Secure PDF upload/review actions: backendSecret validation above is mandatory.
    if (String(data.action || "").indexOf("admin.upload.") === 0) {
      const uploadResult = swamijiAdminUploadAction_(data);
      return ContentService.createTextOutput(JSON.stringify(uploadResult))
        .setMimeType(ContentService.MimeType.JSON);
    }

    // Validate messages
    if (
      !Array.isArray(data.messages) ||
      data.messages.length === 0 ||
      data.messages.length > CONFIG.MAX_MESSAGES
    ) {
      throw new Error("Invalid message request.");
    }

    const reply = chatWithSwamiji(data.messages);

    return ContentService
      .createTextOutput(JSON.stringify({
        reply: reply
      }))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (error) {
    return ContentService
      .createTextOutput(JSON.stringify({
        error: error.message || "Backend error"
      }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
function generateSwamijiSecret() {
  const secret = Utilities.getUuid() +
    Utilities.getUuid() +
    Utilities.getUuid();

  Logger.log(secret);
}


// CHECK API KEY CONFIGURATION
function checkSwamijiSetup() {
  const key = PropertiesService
    .getScriptProperties()
    .getProperty("GEMINI_API_KEY");

  if (!key) {
    return "ERROR: GEMINI_API_KEY is missing.";
  }

  return "SWAMIJI setup successful.";
}

// CHECK WHETHER ERROR IS TEMPORARY
function isTemporaryError(code, message) {
  const msg = String(message || "").toLowerCase();

  return (
    code === 429 ||
    code === 500 ||
    code === 502 ||
    code === 503 ||
    code === 504 ||
    msg.includes("high demand") ||
    msg.includes("overloaded") ||
    msg.includes("temporarily unavailable") ||
    msg.includes("resource exhausted") ||
    msg.includes("try again later")
  );
}

// CALL ONE GEMINI MODEL
function callGeminiModel(model, apiKey, contents) {

  const url =
    "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(model) +
    ":generateContent?key=" +
    encodeURIComponent(apiKey);

  
const payload = {

  systemInstruction: {
    parts: [{
      text:
       SYSTEM_PROMPT +
"\n\n" +
buildSwamijiMemoryContext_() +
"\n\n" +
getSwamijiKnowledgeContext_(contents)+
        "\n\nIMPORTANT: Use saved user memory when relevant. " +
        "Do not claim saved information is unknown. " +
        "Never invent personal details."
    }]
  },

  contents: contents,

  generationConfig: {
    temperature: 0.7,
    maxOutputTokens: CONFIG.MAX_OUTPUT_TOKENS
  }

};




  const response = UrlFetchApp.fetch(url, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  const status = response.getResponseCode();
  const responseText = response.getContentText();

  let result = {};

  try {
    result = JSON.parse(responseText || "{}");
  } catch (e) {
    throw new Error(
      "Gemini returned an unreadable response."
    );
  }

  if (status < 200 || status >= 300) {

    const message =
      result.error && result.error.message
        ? result.error.message
        : "Gemini API request failed.";

    const error = new Error(message);
    error.statusCode = status;

    throw error;
  }

  const parts =
    result.candidates &&
    result.candidates[0] &&
    result.candidates[0].content
      ? result.candidates[0].content.parts || []
      : [];

  const reply = parts
    .map(function(part) {
      return part.text || "";
    })
    .join("")
    .trim();

  if (!reply) {
    throw new Error(
      "AI returned an empty response."
    );
  }

  return reply;
}

// MAIN AI CHAT FUNCTION
function chatWithSwamiji(messages) {

  const apiKey = PropertiesService
    .getScriptProperties()
    .getProperty("GEMINI_API_KEY");

  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY सेट नहीं है। Script Properties में API Key जोड़ें।"
    );
  }

  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error("कृपया अपना संदेश लिखें।");
  }

  // Prepare conversation history
  const contents = messages
    .slice(-CONFIG.MAX_MESSAGES)
    .map(function(message) {

      const role =
        message.role === "assistant"
          ? "model"
          : "user";

      const content = String(message.content || "")
        .trim()
        .slice(0, CONFIG.MAX_INPUT_CHARS);

      if (!content) return null;

      return {
        role: role,
        parts: [{ text: content }]
      };

    })
    .filter(Boolean);

  if (!contents.length) {
    throw new Error("संदेश खाली है।");
  }

  // Automatic model fallback
  let lastError = null;

  for (let i = 0; i < CONFIG.MODELS.length; i++) {

    const model = CONFIG.MODELS[i];

    for (
      let attempt = 1;
      attempt <= CONFIG.RETRY_COUNT;
      attempt++
    ) {

      
      try {

        const reply = callGeminiModel(
          model,
          apiKey,
          contents
        );

        return reply;

      } catch (error) {

        lastError = error;

        const status = error.statusCode || 0;

        const temporary = isTemporaryError(
          status,
          error.message
        );


        // Do not retry permanent errors
        if (!temporary) {
          throw new Error(
            "Gemini API Error: " + error.message
          );
        }

        // Retry the same model before fallback
        if (attempt < CONFIG.RETRY_COUNT) {

          Utilities.sleep(
            CONFIG.RETRY_DELAY_MS * attempt
          );

        }
      }
    }

    // If this model failed temporarily,
    // automatically try the next model.
  }

  throw new Error(
    "SWAMIJI के सभी AI मॉडल इस समय व्यस्त हैं। " +
    "कृपया थोड़ी देर बाद पुनः प्रयास करें। " +
    "तकनीकी विवरण: " +
    (lastError ? lastError.message : "Unknown error")
  );
}

/**
 * SWAMIJI DAY 2
 * PERSISTENT MEMORY DATABASE
 */

// Create SWAMIJI Memory Database
function createSwamijiMemoryDatabase() {

  const properties =
    PropertiesService.getScriptProperties();

  let spreadsheetId =
    properties.getProperty("SWAMIJI_MEMORY_DB_ID");

  let spreadsheet;

  // Reuse existing database if already created
  if (spreadsheetId) {
    spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  } else {

    spreadsheet = SpreadsheetApp.create(
      "SWAMIJI - Persistent Memory Database"
    );

    spreadsheetId = spreadsheet.getId();

    properties.setProperty(
      "SWAMIJI_MEMORY_DB_ID",
      spreadsheetId
    );
  }

  let sheet = spreadsheet.getSheetByName("Memory");

  if (!sheet) {
    sheet = spreadsheet.insertSheet("Memory");
  }

  if (sheet.getLastRow() === 0) {

    sheet.appendRow([
      "Timestamp",
      "Memory Type",
      "Memory Key",
      "Memory Value",
      "Source"
    ]);

    sheet.getRange("A1:E1")
      .setFontWeight("bold")
      .setBackground("#EADCF8");

    sheet.setFrozenRows(1);
  }

  return {
    status: "SUCCESS",
    message: "SWAMIJI Memory Database created successfully.",
    databaseUrl: spreadsheet.getUrl()
  };
}

function buildSwamijiMemoryContext_() {

  const memories = getSwamijiMemories();

  if (!memories || memories.length === 0) {
    return "No saved memories available.";
  }

  const recentMemories = memories.slice(-30);

  const memoryLines = recentMemories.map(function(item) {
    return (
      "Type: " + item.type +
      "\nKey: " + item.key +
      "\nValue: " + item.value
    );
  });

  return (
    "SAVED USER MEMORY:\n" +
    memoryLines.join("\n\n")
  );
}


function testSwamijiMemoryRecall() {

  const context = buildSwamijiMemoryContext_();

  Logger.log(context);

  return "Memory Recall Test Successful.";
}

/**
 * SWAMIJI MEMORY DATABASE READER
 */

function getSwamijiMemories() {

  const id = PropertiesService
    .getScriptProperties()
    .getProperty("SWAMIJI_MEMORY_DB_ID");

  if (!id) {
    throw new Error(
      "SWAMIJI_MEMORY_DB_ID is missing."
    );
  }

  const spreadsheet =
    SpreadsheetApp.openById(id);

  const sheet =
    spreadsheet.getSheetByName("Memory");

  if (!sheet) {
    throw new Error("Memory sheet not found.");
  }

  const lastRow = sheet.getLastRow();

  if (lastRow < 2) {
    return [];
  }

  const data = sheet
    .getRange(2, 1, lastRow - 1, 5)
    .getValues();

  return data.map(function(row) {

    return {
      timestamp: row[0],
      type: row[1],
      key: row[2],
      value: row[3],
      source: row[4]
    };

  });
}

function addSwamijiCoreMemories() {
  saveSwamijiMemory(
    "Identity",
    "user_identity",
    "Name: Umesh Verma. Designation: ARP Maths. Block: Masauli. District: Barabanki. State: Uttar Pradesh. Creator Identity: UMESH VERMA | A DIGITAL CREATOR.",
    "User confirmed"
  );


  saveSwamijiMemory(
    "Project Vision",
    "swamiji_vision",
    "SWAMIJI is a values-driven AI Education Assistant designed to empower teachers through AI, educational intelligence, persistent memory and a reliable knowledge base. Motto: Technology with a Conscience. जहाँ बुद्धिमत्ता के साथ संवेदनशीलता भी हो।",
    "User confirmed"
  );

  return "SWAMIJI core memories added successfully.";
}


function saveSwamijiMemory(type, key, value, source) {
  const id = PropertiesService.getScriptProperties()
    .getProperty("SWAMIJI_MEMORY_DB_ID");

  if (!id) {
    throw new Error("Memory Database ID not found.");
  }

  if (!type || !key || !value) {
    throw new Error("Memory type, key and value are required.");
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const spreadsheet = SpreadsheetApp.openById(id);
    const sheet = spreadsheet.getSheetByName("Memory");

    if (!sheet) {
      throw new Error("Memory sheet not found.");
    }

    sheet.appendRow([
      new Date(),
      String(type).slice(0, 100),
      String(key).slice(0, 200),
      String(value).slice(0, 5000),
      String(source || "SWAMIJI").slice(0, 100)
    ]);

    return "Memory saved successfully.";

  } finally {
    lock.releaseLock();
  }
}

function createSwamijiKnowledgeBase() {
  const id = PropertiesService.getScriptProperties()
    .getProperty("SWAMIJI_MEMORY_DB_ID");

  if (!id) {
    throw new Error("SWAMIJI database ID not found.");
  }

  const ss = SpreadsheetApp.openById(id);
  let sheet = ss.getSheetByName("KnowledgeBase");

  if (sheet) {
    return "KnowledgeBase sheet already exists. No changes made.";
  }

  sheet = ss.insertSheet("KnowledgeBase");

  const headers = [
    "Document ID",
    "Category",
    "Topic",
    "Class",
    "Language",
    "Content",
    "Source Title",
    "Source URL",
    "Verification Status",
    "Last Updated"
  ];

  sheet.getRange(1, 1, 1, headers.length)
    .setValues([headers]);

  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, headers.length)
    .setFontWeight("bold");

  return "SWAMIJI KnowledgeBase created successfully.";
}

function addSwamijiKnowledgeTest() {
  const id = PropertiesService.getScriptProperties()
    .getProperty("SWAMIJI_MEMORY_DB_ID");

  const ss = SpreadsheetApp.openById(id);
  const sheet = ss.getSheetByName("KnowledgeBase");

  if (!sheet) {
    throw new Error("KnowledgeBase sheet not found.");
  }

  if (sheet.getLastRow() > 1) {
    return "KnowledgeBase already contains data. No test row added.";
  }

  sheet.appendRow([
    "KB-0001",
    "Mathematics",
    "गणित शिक्षण का उद्देश्य",
    "Class 6-8",
    "Hindi",
    "गणित शिक्षण का उद्देश्य विद्यार्थियों में तार्किक चिंतन, समस्या समाधान, गणना कौशल और दैनिक जीवन में गणित के प्रयोग की क्षमता विकसित करना है।",
    "SWAMIJI Knowledge Test",
    "",
    "AI-generated - Verify before use",
    new Date()
  ]);

  return "First KnowledgeBase test entry added.";
}

function getSwamijiKnowledgeContext_(contents) {
  const id = PropertiesService.getScriptProperties()
    .getProperty("SWAMIJI_MEMORY_DB_ID");

  if (!id) return "KnowledgeBase database unavailable.";

  const ss = SpreadsheetApp.openById(id);
  const sheet = ss.getSheetByName("KnowledgeBase");

  if (!sheet || sheet.getLastRow() < 2) {
    return "No knowledge records available.";
  }

  // Extract the latest user question
  let query = "";

  for (let i = (contents || []).length - 1; i >= 0; i--) {
    const item = contents[i];

    if (item.role === "user") {
      query = (item.parts || [])
        .map(p => p.text || "")
        .join(" ");
      break;
    }
  }

  if (!query) return "No user question found.";

  const rows = sheet.getDataRange().getValues();
  const terms = query.toLowerCase()
    .split(/[\s,।?!]+/)
    .filter(word => word.length > 2);

  const matches = [];

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];

    const searchable = [
      row[1], row[2], row[3],
      row[4], row[5], row[6]
    ].join(" ").toLowerCase();

    let score = 0;

    terms.forEach(term => {
      if (searchable.includes(term)) score++;
    });

    if (score > 0) {
      matches.push({
        score: score,
        content: [
          "Category: " + row[1],
          "Topic: " + row[2],
          "Class: " + row[3],
          "Language: " + row[4],
          "Content: " + row[5],
          "Source: " + row[6],
          "Verification: " + row[8]
        ].join("\n")
      });
    }
  }

  matches.sort((a, b) => b.score - a.score);

  if (!matches.length) {
    return "No directly matching KnowledgeBase records found. Answer using general knowledge and clearly distinguish it from saved knowledge.";
  }

  return "RELEVANT SWAMIJI KNOWLEDGEBASE RECORDS:\n\n" +
    matches.slice(0, 5)
      .map(item => item.content)
      .join("\n\n---\n\n");
}

function createSwamijiDocumentLibrary() {
  const properties = PropertiesService.getScriptProperties();

  let folderId = properties.getProperty(
    "SWAMIJI_DOCUMENT_FOLDER_ID"
  );

  if (folderId) {
    const existingFolder = DriveApp.getFolderById(folderId);

    return "Document Library already exists: " +
      existingFolder.getUrl();
  }

  const folder = DriveApp.createFolder(
    "SWAMIJI - Educational Knowledge Library"
  );

  properties.setProperty(
    "SWAMIJI_DOCUMENT_FOLDER_ID",
    folder.getId()
  );

  return "SWAMIJI Document Library created: " +
    folder.getUrl();
}
function listSwamijiPDFs() {
  const folderId = PropertiesService
    .getScriptProperties()
    .getProperty("SWAMIJI_DOCUMENT_FOLDER_ID");

  const folder = DriveApp.getFolderById(folderId);
  const files = folder.getFilesByType(MimeType.PDF);

  let count = 0;

  while (files.hasNext()) {
    const file = files.next();
    count++;

    Logger.log(
      "PDF " + count +
      " | Name: " + file.getName() +
      " | ID: " + file.getId()
    );
  }

  Logger.log("Total PDFs found: " + count);
}
function testSwamijiPDFExtraction() {

  const folderId = PropertiesService
    .getScriptProperties()
    .getProperty("SWAMIJI_DOCUMENT_FOLDER_ID");

  const folder = DriveApp.getFolderById(folderId);
  const files = folder.getFilesByType(MimeType.PDF);

  if (!files.hasNext()) {
    Logger.log("No PDF found.");
    return;
  }

  const pdf = files.next();

  const blob = pdf.getBlob();

  const convertedFile = Drive.Files.create(
    {
      name: "SWAMIJI OCR - " + pdf.getName(),
      mimeType: "application/vnd.google-apps.document"
    },
    blob,
    {
      ocrLanguage: "hi"
    }
  );

  const document = DocumentApp.openById(convertedFile.id);
  const extractedText = document.getBody().getText();

  Logger.log("PDF NAME: " + pdf.getName());
  Logger.log("EXTRACTED TEXT LENGTH: " + extractedText.length);
  Logger.log("EXTRACTED TEXT PREVIEW:");
  Logger.log(extractedText.substring(0, 3000));
}
function generateAdminSessionSecret() {
  Logger.log(
    Utilities.getUuid() +
    Utilities.getUuid() +
    Utilities.getUuid()
  );
}


/**
 * SWAMIJI ADMIN API — READ ONLY
 * Returns a bounded snapshot of PDFs, KnowledgeBase and Memory.
 * The doPost() backendSecret check runs before this function is called.
 */
function swamijiAdminList_(adminEmail) {
  if (String(adminEmail || "").toLowerCase() !== "upsandka@gmail.com") {
    throw new Error("Unauthorised admin account.");
  }

  const props = PropertiesService.getScriptProperties();
  const databaseId = props.getProperty("SWAMIJI_MEMORY_DB_ID");
  const folderId = props.getProperty("SWAMIJI_DOCUMENT_FOLDER_ID");

  if (!databaseId) {
    throw new Error("SWAMIJI_MEMORY_DB_ID is not configured.");
  }

  const ss = SpreadsheetApp.openById(databaseId);
  const memorySheet = ss.getSheetByName("Memory");
  const kbSheet = ss.getSheetByName("KnowledgeBase");

  function rowsAsObjects_(sheet, headers, limit) {
    if (!sheet || sheet.getLastRow() < 2) return [];
    const count = Math.min(sheet.getLastRow() - 1, limit);
    const values = sheet.getRange(2, 1, count, headers.length).getDisplayValues();

    return values.map(function(row) {
      const item = {};
      headers.forEach(function(header, index) {
        item[header] = row[index];
      });
      return item;
    });
  }

  const pdfs = [];
  if (folderId) {
    const folder = DriveApp.getFolderById(folderId);
    const iterator = folder.getFilesByType(MimeType.PDF);

    while (iterator.hasNext() && pdfs.length < 100) {
      const file = iterator.next();
      pdfs.push({
        id: file.getId(),
        name: file.getName(),
        mimeType: file.getMimeType(),
        size: file.getSize(),
        updated: file.getLastUpdated().toISOString(),
        url: file.getUrl()
      });
    }
  }

  return {
    ok: true,
    pdfs: pdfs,
    memory: rowsAsObjects_(
      memorySheet,
      ["Timestamp", "Memory Type", "Memory Key", "Memory Value", "Source"],
      100
    ),
    knowledgeBase: rowsAsObjects_(
      kbSheet,
      [
        "Document ID", "Category", "Topic", "Class", "Language", "Content",
        "Source Title", "Source URL", "Verification Status", "Last Updated"
      ],
      100
    ),
    counts: {
      pdfs: pdfs.length,
      memory: memorySheet ? Math.max(0, memorySheet.getLastRow() - 1) : 0,
      knowledgeBase: kbSheet ? Math.max(0, kbSheet.getLastRow() - 1) : 0
    }
  };
}

/**
 * SWAMIJI PDF UPLOAD PHASE 2 — PATCH
 * Add this file's functions to the deployed Apps Script project.
 * In doPost(e), AFTER backendSecret validation and BEFORE chat message validation,
 * add:
 * if (String(data.action || "").indexOf("admin.upload.") === 0) {
 *   const result = swamijiAdminUploadAction_(data);
 *   return ContentService.createTextOutput(JSON.stringify(result))
 *     .setMimeType(ContentService.MimeType.JSON);
 * }
 *
 * Requires Advanced Google service: Drive API v3 (already enabled in this project).
 * Uses existing SWAMIJI_MEMORY_DB_ID and SWAMIJI_DOCUMENT_FOLDER_ID properties.
 */
const SWAMIJI_UPLOAD_MAX_BYTES_ = 10 * 1024 * 1024;
const SWAMIJI_UPLOAD_CHUNK_BYTES_ = 1024 * 1024;
const SWAMIJI_UPLOAD_ADMIN_ = "upsandka@gmail.com";
const SWAMIJI_UPLOAD_OCR_LIMIT_ = 45000;

function swamijiAdminUploadAction_(data) {
  if (String(data.adminEmail || "").toLowerCase() !== SWAMIJI_UPLOAD_ADMIN_) {
    throw new Error("Unauthorised admin account.");
  }
  const action = String(data.action || "");
  if (action === "admin.upload.init") return swamijiUploadInit_(data);
  if (action === "admin.upload.chunk") return swamijiUploadChunk_(data);
  if (action === "admin.upload.finalize") return swamijiUploadFinalize_(data);
  if (action === "admin.upload.pending") return swamijiUploadPending_();
  if (action === "admin.upload.retryOcr") return swamijiUploadRetryOcr_(data);
  if (action === "admin.upload.approve") return swamijiUploadApprove_(data);
  if (action === "admin.upload.reject") return swamijiUploadReject_(data);
  throw new Error("Unsupported upload action.");
}

function swamijiUploadSheets_() {
  const id = PropertiesService.getScriptProperties().getProperty("SWAMIJI_MEMORY_DB_ID");
  if (!id) throw new Error("SWAMIJI_MEMORY_DB_ID is not configured.");
  const ss = SpreadsheetApp.openById(id);
  let uploads = ss.getSheetByName("PDFUploads");
  if (!uploads) {
    uploads = ss.insertSheet("PDFUploads");
    uploads.setFrozenRows(1);
  }
  // Backward-compatible schema migration for an existing PDFUploads sheet.
  if (uploads.getMaxColumns() < 15) uploads.insertColumnsAfter(uploads.getMaxColumns(),15-uploads.getMaxColumns());
  uploads.getRange(1,1,1,15).setValues([["Upload ID","Filename","Size","Chunk Count","Status","Created","Drive File ID","Category","Topic","Class","Language","OCR Text","OCR Status","Decision Date","OCR Started"]]);
  let chunks = ss.getSheetByName("PDFUploadChunks");
  if (!chunks) {
    chunks = ss.insertSheet("PDFUploadChunks");
    chunks.appendRow(["Upload ID","Chunk Index","Temp File ID"]);
    chunks.setFrozenRows(1);
  }
  return {ss:ss, uploads:uploads, chunks:chunks};
}

function swamijiUploadRow_(sheet, uploadId) {
  const values = sheet.getDataRange().getValues();
  for (let i=1;i<values.length;i++) if (String(values[i][0]) === String(uploadId)) {
    return {row:i+1, values:values[i]};
  }
  return null;
}

function swamijiUploadInit_(data) {
  const name = String(data.filename || "").trim();
  const size = Number(data.size);
  const count = Number(data.chunkCount);
  if (!name || name.length > 180 || /[\\/\\u0000-\\u001f]/.test(name) || !/\.pdf$/i.test(name)) throw new Error("A valid PDF filename is required.");
  if (!Number.isInteger(size) || size < 1 || size > SWAMIJI_UPLOAD_MAX_BYTES_) throw new Error("PDF must be between 1 byte and 10 MB.");
  const expected = Math.ceil(size / SWAMIJI_UPLOAD_CHUNK_BYTES_);
  if (!Number.isInteger(count) || count !== expected || count > 10) throw new Error("Invalid chunk count.");
  const id = Utilities.getUuid().replace(/-/g,"");
  const db = swamijiUploadSheets_();
  db.uploads.appendRow([id,name,size,count,"RECEIVING",new Date(),"",String(data.category||"").slice(0,100),String(data.topic||"").slice(0,200),String(data.className||"").slice(0,50),String(data.language||"").slice(0,50),"","NOT_RUN","", ""]);
  return {ok:true,uploadId:id,chunkBytes:SWAMIJI_UPLOAD_CHUNK_BYTES_,chunkCount:count};
}

function swamijiUploadTempFolder_() {
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty("SWAMIJI_UPLOAD_TEMP_FOLDER_ID");
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const parentId = props.getProperty("SWAMIJI_DOCUMENT_FOLDER_ID");
  if (!parentId) throw new Error("SWAMIJI_DOCUMENT_FOLDER_ID is not configured.");
  const folder = DriveApp.getFolderById(parentId).createFolder("_SWAMIJI_UPLOAD_TEMP");
  props.setProperty("SWAMIJI_UPLOAD_TEMP_FOLDER_ID", folder.getId());
  return folder;
}

function swamijiUploadChunk_(data) {
  const id = String(data.uploadId || "");
  const index = Number(data.chunkIndex);
  if (!/^[a-f0-9]{32}$/.test(id) || !Number.isInteger(index) || index < 0) throw new Error("Invalid upload chunk metadata.");
  const db = swamijiUploadSheets_();
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const upload = swamijiUploadRow_(db.uploads,id);
    if (!upload || upload.values[4] !== "RECEIVING") throw new Error("Upload session is not active.");
    const count = Number(upload.values[3]), total = Number(upload.values[2]);
    if (index >= count) throw new Error("Chunk index is out of range.");
    const encoded = String(data.chunkBase64 || "");
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded) || encoded.length > 1400000) throw new Error("Invalid or oversized chunk.");
    const bytes = Utilities.base64Decode(encoded);
    const expectedBytes = index === count-1 ? total - index*SWAMIJI_UPLOAD_CHUNK_BYTES_ : SWAMIJI_UPLOAD_CHUNK_BYTES_;
    if (bytes.length !== expectedBytes) throw new Error("Chunk byte length does not match expected size.");
    const existing = db.chunks.getDataRange().getValues();
    for (let i=1;i<existing.length;i++) if (String(existing[i][0])===id && Number(existing[i][1])===index) throw new Error("This chunk was already received.");
    const tempFolder = swamijiUploadTempFolder_();
    const temp = tempFolder.createFile(Utilities.newBlob(bytes,"application/octet-stream","swamiji-chunk-"+id+"-"+index));
    db.chunks.appendRow([id,index,temp.getId()]);
    return {ok:true,chunkIndex:index,receivedBytes:bytes.length};
  } finally { lock.releaseLock(); }
}

function swamijiUploadFinalize_(data) {
  const id = String(data.uploadId || "");
  if (!/^[a-f0-9]{32}$/.test(id)) throw new Error("Invalid upload ID.");
  const db = swamijiUploadSheets_();
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  let pdfId = "", filename = "";
  try {
    const upload = swamijiUploadRow_(db.uploads,id);
    if (!upload || upload.values[4] !== "RECEIVING") throw new Error("Upload is not ready to finalize.");
    const count = Number(upload.values[3]), expectedSize = Number(upload.values[2]);
    const rows = db.chunks.getDataRange().getValues().slice(1)
      .filter(r=>String(r[0])===id).sort((a,b)=>Number(a[1])-Number(b[1]));
    if (rows.length !== count || rows.some((r,i)=>Number(r[1])!==i)) throw new Error("Upload is incomplete: one or more chunks are missing.");

    const bytes = [];
    rows.forEach(r=>{
      const part = DriveApp.getFileById(String(r[2])).getBlob().getBytes();
      for (let j=0;j<part.length;j++) bytes.push(part[j]);
    });
    if (bytes.length !== expectedSize || bytes.length > SWAMIJI_UPLOAD_MAX_BYTES_) throw new Error("Final PDF size validation failed.");
    if (bytes.length < 5 || bytes[0] !== 37 || bytes[1] !== 80 || bytes[2] !== 68 || bytes[3] !== 70 || bytes[4] !== 45) throw new Error("The uploaded file does not have a valid PDF signature.");
    const folderId = PropertiesService.getScriptProperties().getProperty("SWAMIJI_DOCUMENT_FOLDER_ID");
    if (!folderId) throw new Error("SWAMIJI_DOCUMENT_FOLDER_ID is not configured.");
    filename = String(upload.values[1]);
    const pdf = DriveApp.getFolderById(folderId).createFile(Utilities.newBlob(bytes,MimeType.PDF,filename));
    pdfId = pdf.getId();

    db.uploads.getRange(upload.row,5).setValue("OCR_QUEUED");
    db.uploads.getRange(upload.row,7).setValue(pdfId);
    db.uploads.getRange(upload.row,13).setValue("OCR_QUEUED");
    db.uploads.getRange(upload.row,15).setValue("");
    rows.forEach(r=>{try{DriveApp.getFileById(String(r[2])).setTrashed(true);}catch(cleanupError){}});
    const chunkRows=db.chunks.getDataRange().getValues();
    const deleteRows=[];
    for(let i=1;i<chunkRows.length;i++)if(String(chunkRows[i][0])===id)deleteRows.push(i+1);
    deleteRows.sort((a,b)=>b-a).forEach(rowNumber=>db.chunks.deleteRow(rowNumber));
  } finally {
    lock.releaseLock();
  }

  try {
    swamijiSchedulePdfOcrWorker_();
  } catch (err) {
    const current=swamijiUploadRow_(db.uploads,id);
    if(current){db.uploads.getRange(current.row,5).setValue("OCR_QUEUE_ERROR");db.uploads.getRange(current.row,13).setValue("OCR_QUEUE_ERROR");}
    return {ok:true,status:"OCR_QUEUE_ERROR",filename:filename,fileId:pdfId,message:"PDF Drive में सुरक्षित है; OCR worker schedule नहीं हो सका। Admin retry कर सकता है।"};
  }
  return {ok:true,status:"OCR_QUEUED",filename:filename,fileId:pdfId,message:"PDF Drive में सुरक्षित है। OCR background process में चलेगा।"};
}

function swamijiSchedulePdfOcrWorker_() {
  const exists=ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==="swamijiProcessPdfOcrQueue_");
  if(!exists) ScriptApp.newTrigger("swamijiProcessPdfOcrQueue_").timeBased().after(60000).create();
}

function swamijiProcessPdfOcrQueue_() {
  // Remove the one-shot trigger that invoked this run. A fresh trigger is
  // created at the end if more queued jobs remain.
  ScriptApp.getProjectTriggers().forEach(trigger=>{
    if(trigger.getHandlerFunction()==="swamijiProcessPdfOcrQueue_"){
      try{ScriptApp.deleteTrigger(trigger);}catch(triggerCleanupError){}
    }
  });
  const db=swamijiUploadSheets_(), lock=LockService.getScriptLock();
  let job=null;
  lock.waitLock(10000);
  try {
    const values=db.uploads.getDataRange().getValues();
    for(let i=1;i<values.length;i++){
      if(String(values[i][4])==="OCR_QUEUED"){
        job={row:i+1,id:String(values[i][0]),fileId:String(values[i][6]),filename:String(values[i][1])};
        db.uploads.getRange(i+1,5).setValue("OCR_PROCESSING");
        db.uploads.getRange(i+1,13).setValue("OCR_PROCESSING");
        db.uploads.getRange(i+1,15).setValue(new Date());
        break;
      }
    }
  } finally {lock.releaseLock();}

  if(job){
    let extracted="",ocrStatus="OCR_FAILED_REVIEW_REQUIRED";
    try{
      const pdf=DriveApp.getFileById(job.fileId);
      const converted=Drive.Files.create(
        {name:"SWAMIJI OCR "+job.filename,mimeType:"application/vnd.google-apps.document"},
        pdf.getBlob(),{ocrLanguage:"hi"}
      );
      try{extracted=DocumentApp.openById(converted.id).getBody().getText();}
      finally{try{DriveApp.getFileById(converted.id).setTrashed(true);}catch(cleanupError){}}
      if(extracted&&extracted.length<=SWAMIJI_UPLOAD_OCR_LIMIT_)ocrStatus="OCR_READY";
      else if(extracted){extracted=extracted.substring(0,SWAMIJI_UPLOAD_OCR_LIMIT_);ocrStatus="OCR_TRUNCATED_REVIEW_REQUIRED";}
      else ocrStatus="OCR_EMPTY_REVIEW_REQUIRED";
    }catch(err){ocrStatus="OCR_FAILED_REVIEW_REQUIRED";}

    const finishLock=LockService.getScriptLock();finishLock.waitLock(10000);
    try{
      const current=swamijiUploadRow_(db.uploads,job.id);
      if(current&&current.values[4]==="OCR_PROCESSING"){
        db.uploads.getRange(current.row,5).setValue("PENDING_REVIEW");
        db.uploads.getRange(current.row,12).setValue(extracted);
        db.uploads.getRange(current.row,13).setValue(ocrStatus);
      }
    }finally{finishLock.releaseLock();}
  }
  if(db.uploads.getDataRange().getValues().some((r,i)=>i>0&&String(r[4])==="OCR_QUEUED"))swamijiSchedulePdfOcrWorker_();
}

function swamijiUploadRetryOcr_(data) {
  const id=String(data.uploadId||"");
  if(!/^[a-f0-9]{32}$/.test(id))throw new Error("Invalid upload ID.");
  const db=swamijiUploadSheets_(),lock=LockService.getScriptLock();lock.waitLock(10000);
  try{
    const upload=swamijiUploadRow_(db.uploads,id);
    if(!upload||!upload.values[6])throw new Error("Saved PDF not found.");
    const allowed=["OCR_QUEUE_ERROR","PENDING_REVIEW"];
    const status=String(upload.values[4]),ocr=String(upload.values[12]||"");
    if(!allowed.includes(status)||["OCR_READY","OCR_QUEUED","OCR_PROCESSING"].includes(ocr))throw new Error("This PDF is not eligible for OCR retry.");
    db.uploads.getRange(upload.row,5).setValue("OCR_QUEUED");
    db.uploads.getRange(upload.row,12).setValue("");
    db.uploads.getRange(upload.row,13).setValue("OCR_QUEUED");
    db.uploads.getRange(upload.row,15).setValue("");
  }finally{lock.releaseLock();}
  swamijiSchedulePdfOcrWorker_();
  return {ok:true,status:"OCR_QUEUED",message:"OCR retry queue में जोड़ दिया गया है।"};
}

function swamijiUploadPending_() {
  const db=swamijiUploadSheets_(),lock=LockService.getScriptLock();
  const out=[],now=Date.now(),staleAfterMs=8*60*1000;
  lock.waitLock(10000);
  try {
    const values=db.uploads.getDataRange().getValues();
    for(let i=1;i<values.length;i++){
      let status=String(values[i][4]||""),ocrStatus=String(values[i][12]||"");
      const started=values[i][14] instanceof Date?values[i][14].getTime():0;
      if(status==="OCR_PROCESSING"&&started>0&&now-started>staleAfterMs){
        db.uploads.getRange(i+1,5).setValue("PENDING_REVIEW");
        db.uploads.getRange(i+1,13).setValue("OCR_FAILED_REVIEW_REQUIRED");
        status="PENDING_REVIEW";ocrStatus="OCR_FAILED_REVIEW_REQUIRED";
      }
      if(["OCR_QUEUED","OCR_PROCESSING","PENDING_REVIEW","OCR_QUEUE_ERROR"].includes(status)){
        out.push({uploadId:String(values[i][0]),filename:String(values[i][1]),size:Number(values[i][2]),status:status,fileId:String(values[i][6]),category:String(values[i][7]),topic:String(values[i][8]),className:String(values[i][9]),language:String(values[i][10]),preview:String(values[i][11]||""),ocrStatus:ocrStatus,ocrStarted:values[i][14] instanceof Date?values[i][14].toISOString():""});
      }
    }
  } finally {lock.releaseLock();}
  return {ok:true,pending:out.slice(-50)};
}

function swamijiUploadApprove_(data) {
  const id=String(data.uploadId||""), db=swamijiUploadSheets_(), lock=LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const upload=swamijiUploadRow_(db.uploads,id);
    if (String(data.confirmApproval || "") !== "APPROVE") throw new Error("Explicit approval confirmation is required.");
    if (!upload || upload.values[4]!=="PENDING_REVIEW") throw new Error("This PDF is not awaiting approval.");
    if (String(upload.values[12] || "") !== "OCR_READY") throw new Error("OCR is incomplete or failed. This PDF cannot be published automatically.");
    const ss=db.ss, kb=ss.getSheetByName("KnowledgeBase");
    if (!kb) throw new Error("KnowledgeBase sheet not found.");
    const text=String(upload.values[11]||"");
    if (!text.trim()) throw new Error("OCR text is empty. This PDF cannot be published to KnowledgeBase.");
    const docId="PDF-"+id.slice(0,12).toUpperCase();
    // Prevent duplicate KnowledgeBase rows if a request is retried after a partial write.
    const last=kb.getLastRow();
    const existingIds=last>1?kb.getRange(2,1,last-1,1).getDisplayValues().flat():[];
    if (existingIds.indexOf(docId)===-1) {
      kb.appendRow([docId,upload.values[7],upload.values[8],upload.values[9],upload.values[10],text,upload.values[1],String(upload.values[6]),"Admin Approved",new Date()]);
    }
    db.uploads.getRange(upload.row,5).setValue("APPROVED");
    db.uploads.getRange(upload.row,14).setValue(new Date());
    return {ok:true,status:"APPROVED",documentId:docId};
  } finally { lock.releaseLock(); }
}

function swamijiUploadReject_(data) {
  const id=String(data.uploadId||"");
  if (!/^[a-f0-9]{32}$/.test(id)) throw new Error("Invalid upload ID.");
  const db=swamijiUploadSheets_(), lock=LockService.getScriptLock(); lock.waitLock(10000);
  try {
    const upload=swamijiUploadRow_(db.uploads,id);
    if (!upload || upload.values[4]!=="PENDING_REVIEW") throw new Error("This PDF is not awaiting review.");
    db.uploads.getRange(upload.row,5).setValue("REJECTED");
    db.uploads.getRange(upload.row,14).setValue(new Date());
    return {ok:true,status:"REJECTED"};
  } finally { lock.releaseLock(); }
}
