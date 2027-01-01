# Saving orders to a Google Sheet (required before launch, ~5 minutes)

Every order, online or cash on delivery, becomes one row. When an online payment
is confirmed, its row changes from `PENDING` to `PAID`. Only ship rows marked
`PAID` or `COD - NEW`. Payments made in DOKU's test mode say `TEST - DO NOT SHIP`.

1. Create a Google Sheet with this header row:
   `Order ID | Status | Method | Boxes | Amount | Name | Phone | Email | Address | City | Province | Postcode | Note | Created | Paid at | Source | Tracking no.`
   (You fill in `Tracking no.` yourself. Don't reorder the other columns.)

2. Go to **Extensions → Apps Script** and replace the code with:

   ```javascript
   const COLS = ['externalId','status','method','boxes','amount','name','phone','email',
                 'address','city','province','zip','note','createdAt','paidAt','source'];

   // Text stays text, so 0812... keeps its 0 and nothing runs as a formula.
   function cell(key, v) {
     if (v === undefined || v === '') return '';
     if (key === 'createdAt' || key === 'paidAt') return new Date(v);
     return typeof v === 'string' ? "'" + v.replace(/^'/, '') : v;
   }

   function doPost(e) {
     const lock = LockService.getScriptLock();
     lock.waitLock(20000);
     try {
       const d = JSON.parse(e.postData.contents);
       const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
       const ids = sheet.getRange(1, 1, Math.max(sheet.getLastRow(), 1), 1).getValues().flat();
       const at = ids.indexOf(d.externalId);
       if (at > 0) {
         COLS.forEach((c, i) => { if (d[c] !== undefined) sheet.getRange(at + 1, i + 1).setValue(cell(c, d[c])); });
       } else {
         sheet.appendRow(COLS.map(c => cell(c, d[c])));
       }
       SpreadsheetApp.flush();
       const email = at > 0 ? sheet.getRange(at + 1, COLS.indexOf('email') + 1).getValue() : d.email;
       return ContentService.createTextOutput(JSON.stringify({ ok: true, email: email }))
         .setMimeType(ContentService.MimeType.JSON);
     } finally { lock.releaseLock(); }
   }
   ```

3. **Deploy → New deployment → Web app**. Execute as **Me**, access **Anyone**.
   Copy the URL ending in `/exec`. Treat it like a password.

4. In Vercel, set `ORDER_WEBHOOK_URL` to that URL and redeploy.

5. Place one cash-on-delivery order and one DOKU test payment. Check that both
   rows appear and the second one changes to `TEST - DO NOT SHIP`.
