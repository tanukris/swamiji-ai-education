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
    uploads.appendRow(["Upload ID","Filename","Size","Chunk Count","Status","Created","Drive File ID","Category","Topic","Class","Language","OCR Text","OCR Status","Decision Date"]);
    uploads.setFrozenRows(1);
  }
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
  db.uploads.appendRow([id,name,size,count,"RECEIVING",new Date(),"",String(data.category||"").slice(0,100),String(data.topic||"").slice(0,200),String(data.className||"").slice(0,50),String(data.language||"").slice(0,50),"","NOT_RUN",""]);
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
  const lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    const upload = swamijiUploadRow_(db.uploads,id);
    if (!upload || upload.values[4] !== "RECEIVING") throw new Error("Upload is not ready to finalize.");
    const count = Number(upload.values[3]), expectedSize = Number(upload.values[2]);
    const rows = db.chunks.getDataRange().getValues().slice(1).filter(r=>String(r[0])===id).sort((a,b)=>Number(a[1])-Number(b[1]));
    if (rows.length !== count || rows.some((r,i)=>Number(r[1])!==i)) throw new Error("Upload is incomplete: one or more chunks are missing.");
    let bytes = [];
    rows.forEach(r=>{ bytes = bytes.concat(DriveApp.getFileById(String(r[2])).getBlob().getBytes()); });
    if (bytes.length !== expectedSize || bytes.length > SWAMIJI_UPLOAD_MAX_BYTES_) throw new Error("Final PDF size validation failed.");
    if (bytes.length < 5 || bytes[0] !== 37 || bytes[1] !== 80 || bytes[2] !== 68 || bytes[3] !== 70 || bytes[4] !== 45) throw new Error("The uploaded file does not have a valid PDF signature.");
    const folderId = PropertiesService.getScriptProperties().getProperty("SWAMIJI_DOCUMENT_FOLDER_ID");
    if (!folderId) throw new Error("SWAMIJI_DOCUMENT_FOLDER_ID is not configured.");
    const pdfBlob = Utilities.newBlob(bytes,MimeType.PDF,String(upload.values[1]));
    const pdf = DriveApp.getFolderById(folderId).createFile(pdfBlob);
    let extracted = "", ocrStatus = "OCR_FAILED";
    try {
      const converted = Drive.Files.create({name:"SWAMIJI OCR "+pdf.getName(),mimeType:"application/vnd.google-apps.document"},pdf.getBlob(),{ocrLanguage:"hi"});
      extracted = DocumentApp.openById(converted.id).getBody().getText();
      DriveApp.getFileById(converted.id).setTrashed(true);
      if (extracted && extracted.length <= SWAMIJI_UPLOAD_OCR_LIMIT_) ocrStatus = "OCR_READY";
      else if (extracted) { extracted = extracted.substring(0,SWAMIJI_UPLOAD_OCR_LIMIT_); ocrStatus = "OCR_TRUNCATED_REVIEW_REQUIRED"; }
      else ocrStatus = "OCR_EMPTY_REVIEW_REQUIRED";
    } catch (err) { ocrStatus = "OCR_FAILED_REVIEW_REQUIRED"; }
    db.uploads.getRange(upload.row,5).setValue("PENDING_REVIEW");
    db.uploads.getRange(upload.row,7).setValue(pdf.getId());
    db.uploads.getRange(upload.row,12).setValue(extracted);
    db.uploads.getRange(upload.row,13).setValue(ocrStatus);
    rows.forEach(r=>{ try { DriveApp.getFileById(String(r[2])).setTrashed(true); } catch(e){} });
    return {ok:true,status:"PENDING_REVIEW",filename:pdf.getName(),fileId:pdf.getId(),ocrStatus:ocrStatus,preview:extracted,previewTruncated:ocrStatus==="OCR_TRUNCATED_REVIEW_REQUIRED"};
  } finally { lock.releaseLock(); }
}

function swamijiUploadPending_() {
  const db = swamijiUploadSheets_(), values = db.uploads.getDataRange().getDisplayValues(), out=[];
  for (let i=1;i<values.length;i++) if (values[i][4]==="PENDING_REVIEW") out.push({uploadId:values[i][0],filename:values[i][1],size:Number(values[i][2]),status:values[i][4],fileId:values[i][6],category:values[i][7],topic:values[i][8],className:values[i][9],language:values[i][10],preview:values[i][11],ocrStatus:values[i][12]});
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
    kb.appendRow([docId,upload.values[7],upload.values[8],upload.values[9],upload.values[10],text,upload.values[1],String(upload.values[6]),"Admin Approved",new Date()]);
    db.uploads.getRange(upload.row,5).setValue("APPROVED");
    db.uploads.getRange(upload.row,14).setValue(new Date());
    return {ok:true,status:"APPROVED",documentId:docId};
  } finally { lock.releaseLock(); }
}

function swamijiUploadReject_(data) {
  const db=swamijiUploadSheets_(), upload=swamijiUploadRow_(db.uploads,String(data.uploadId||""));
  if (!upload || upload.values[4]!=="PENDING_REVIEW") throw new Error("This PDF is not awaiting review.");
  db.uploads.getRange(upload.row,5).setValue("REJECTED");
  db.uploads.getRange(upload.row,14).setValue(new Date());
  return {ok:true,status:"REJECTED"};
}
