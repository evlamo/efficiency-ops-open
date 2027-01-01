PRAGMA foreign_keys=OFF;
BEGIN TRANSACTION;
CREATE TABLE IF NOT EXISTS "base_company" (
    position INTEGER PRIMARY KEY,
    companyId TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',
    "logo" TEXT NOT NULL DEFAULT '',
    "logoDark" TEXT NOT NULL DEFAULT '',
    "color" TEXT NOT NULL DEFAULT '#3b5b76',
    "tabTitle" TEXT NOT NULL DEFAULT '',
    "icon" TEXT NOT NULL DEFAULT '',
    "timeZone" TEXT NOT NULL DEFAULT 'America/New_York',
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "taxName" TEXT NOT NULL DEFAULT 'Sales tax',
    "taxPercent" INTEGER NOT NULL DEFAULT 0,
    UNIQUE (companyId, id)
  ) STRICT;
INSERT INTO base_company VALUES(1,'acme','company',2,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','Marlpit Electric','555 0100','office@example.com','1 Old Street','','','#3b5b76','','','America/New_York','USD','Sales tax',800);
CREATE TABLE IF NOT EXISTS "base_people" (
    position INTEGER PRIMARY KEY,
    companyId TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "role" TEXT NOT NULL DEFAULT 'field',
    "active" INTEGER NOT NULL DEFAULT 1,
    UNIQUE (companyId, id)
  ) STRICT;
INSERT INTO base_people VALUES(1,'acme','a5tsd15rvwh6qxe8xekw',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','Olive Owner','olive@example.com','owner',1);
INSERT INTO base_people VALUES(2,'acme','t4f17v6zp85x0yc7aydb',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','Mina Manager','manager@example.com','manager',1);
INSERT INTO base_people VALUES(3,'acme','2xgfxaqrzrva9k1tzq5v',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','Finn Field','field@example.com','field',1);
CREATE TABLE IF NOT EXISTS "base_customers" (
    position INTEGER PRIMARY KEY,
    companyId TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "contact" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "address" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    UNIQUE (companyId, id)
  ) STRICT;
INSERT INTO base_customers VALUES(1,'acme','63pgbymq10ey4k2dq8z4',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','First Customer','','','','','');
CREATE TABLE IF NOT EXISTS "base_jobs" (
    position INTEGER PRIMARY KEY,
    companyId TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "customerId" TEXT NOT NULL DEFAULT '',
    "billing" TEXT NOT NULL DEFAULT 'actual',
    "notes" TEXT NOT NULL DEFAULT '',
    "number" TEXT NOT NULL DEFAULT '',
    "state" TEXT NOT NULL DEFAULT 'open',
    "sourceRef" TEXT DEFAULT null,
    UNIQUE (companyId, id)
  ) STRICT;
CREATE TABLE IF NOT EXISTS "base_modules" (
    position INTEGER PRIMARY KEY,
    companyId TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    "on" INTEGER NOT NULL DEFAULT 0,
    "settings" TEXT NOT NULL DEFAULT '{}',
    UNIQUE (companyId, id)
  ) STRICT;
INSERT INTO base_modules VALUES(1,'acme','pipeline',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z',1,'{}');
INSERT INTO base_modules VALUES(2,'acme','scheduling',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z',1,'{}');
INSERT INTO base_modules VALUES(3,'acme','time',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z',1,'{}');
INSERT INTO base_modules VALUES(4,'acme','expenses',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z',1,'{}');
INSERT INTO base_modules VALUES(5,'acme','approvals',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z',1,'{}');
INSERT INTO base_modules VALUES(6,'acme','invoices',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z',1,'{}');
INSERT INTO base_modules VALUES(7,'acme','inventory',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z',1,'{}');
INSERT INTO base_modules VALUES(8,'acme','renewals',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z',1,'{}');
CREATE TABLE IF NOT EXISTS "base_history" (
    position INTEGER PRIMARY KEY,
    companyId TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    "ref" TEXT NOT NULL DEFAULT '',
    "text" TEXT NOT NULL DEFAULT '',
    "personId" TEXT NOT NULL DEFAULT '',
    "personName" TEXT NOT NULL DEFAULT '',
    UNIQUE (companyId, id)
  ) STRICT;
INSERT INTO base_history VALUES(1,'acme','h5a2w7tpw3v49z95thfm',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','people/t4f17v6zp85x0yc7aydb','Added Mina Manager as Office manager','a5tsd15rvwh6qxe8xekw','Olive Owner');
INSERT INTO base_history VALUES(2,'acme','zw9xjenstm93kg36fh4c',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','people/2xgfxaqrzrva9k1tzq5v','Added Finn Field as Field worker','a5tsd15rvwh6qxe8xekw','Olive Owner');
INSERT INTO base_history VALUES(3,'acme','5jw7637d55spyw39542w',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','customers/63pgbymq10ey4k2dq8z4','Added customer First Customer','a5tsd15rvwh6qxe8xekw','Olive Owner');
INSERT INTO base_history VALUES(4,'acme','m6n0b6es7s0w8n8a731j',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','settings/company','Changed the company details','a5tsd15rvwh6qxe8xekw','Olive Owner');
INSERT INTO base_history VALUES(5,'acme','e89p4gh7m81036cgqnty',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','invoices/fzaftd0q5mh298zfvb3c','Started an invoice for First Customer','a5tsd15rvwh6qxe8xekw','Olive Owner');
INSERT INTO base_history VALUES(6,'acme','79xp4a7xe53c6dc9eagv',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','invoices/fzaftd0q5mh298zfvb3c','Changed the draft','a5tsd15rvwh6qxe8xekw','Olive Owner');
INSERT INTO base_history VALUES(7,'acme','xqzmfqkab9vq402ywz5t',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','invoices/fzaftd0q5mh298zfvb3c','Marked INV-1001 as sent: $153.90, due Mar 24, 2026','a5tsd15rvwh6qxe8xekw','Olive Owner');
INSERT INTO base_history VALUES(8,'acme','81e2fxfaj29mxfz3eg07',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','invoices/fzaftd0q5mh298zfvb3c','Recorded a payment of $153.90','a5tsd15rvwh6qxe8xekw','Olive Owner');
INSERT INTO base_history VALUES(9,'acme','vsh9ze1bpwwxt0ykseht',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','invoices/2wbyt8n3g69s07t64p9t','Started an invoice for First Customer','a5tsd15rvwh6qxe8xekw','Olive Owner');
INSERT INTO base_history VALUES(10,'acme','0dc9ss6kmwzfrcdwphvp',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','invoices/2wbyt8n3g69s07t64p9t','Changed the draft','a5tsd15rvwh6qxe8xekw','Olive Owner');
INSERT INTO base_history VALUES(11,'acme','txh4ndvyx2p48w1qs8nf',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','invoices/2wbyt8n3g69s07t64p9t','Marked INV-1002 as sent: $153.90, due Mar 24, 2026','a5tsd15rvwh6qxe8xekw','Olive Owner');
INSERT INTO base_history VALUES(12,'acme','dc69mpsd57d9p349e46x',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','invoices/t8a9afzh8kxqwptg13fy','Started an invoice for First Customer','a5tsd15rvwh6qxe8xekw','Olive Owner');
INSERT INTO base_history VALUES(13,'acme','w7xav2gzqd6h1h01ass0',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','invoices/t8a9afzh8kxqwptg13fy','Changed the draft','a5tsd15rvwh6qxe8xekw','Olive Owner');
INSERT INTO base_history VALUES(14,'acme','krghcm2n2v1efsp8dxbx',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','invoices/t8a9afzh8kxqwptg13fy','Marked INV-1003 as sent: $153.90, due Mar 24, 2026','a5tsd15rvwh6qxe8xekw','Olive Owner');
INSERT INTO base_history VALUES(15,'acme','53q7pggfp1ar9a125x8m',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','invoices/t8a9afzh8kxqwptg13fy','Voided INV-1003: Wrong customer','a5tsd15rvwh6qxe8xekw','Olive Owner');
INSERT INTO base_history VALUES(16,'acme','cnns6vv4pyj7708ywt0z',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','invoices/r141ra0nr0jttkq11dzb','Started an invoice for First Customer','a5tsd15rvwh6qxe8xekw','Olive Owner');
INSERT INTO base_history VALUES(17,'acme','6v51jz2439nwvgamftby',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','invoices/r141ra0nr0jttkq11dzb','Changed the draft','a5tsd15rvwh6qxe8xekw','Olive Owner');
INSERT INTO base_history VALUES(18,'acme','2xmdas7zjqgyqtyra2kq',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','pipeline/tkfm0kkh6wc8ac1svptw','Added the deal','a5tsd15rvwh6qxe8xekw','Olive Owner');
INSERT INTO base_history VALUES(19,'acme','hswgavadvr586c2qrzee',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','pipeline/tkfm0kkh6wc8ac1svptw','Saved the quote: $216.00','a5tsd15rvwh6qxe8xekw','Olive Owner');
INSERT INTO base_history VALUES(20,'acme','nqee7phseb7rr645eae3',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','pipeline/tkfm0kkh6wc8ac1svptw','Marked Q-1001 as sent, valid until Apr 9, 2026','a5tsd15rvwh6qxe8xekw','Olive Owner');
INSERT INTO base_history VALUES(21,'acme','ya19qjd0krzaghvcmsyk',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','pipeline/1thefc02p8j94y1kcjnv','Added the deal','a5tsd15rvwh6qxe8xekw','Olive Owner');
INSERT INTO base_history VALUES(22,'acme','1x69bdhpf566hg0v84m4',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','pipeline/1thefc02p8j94y1kcjnv','Saved the quote: $216.00','a5tsd15rvwh6qxe8xekw','Olive Owner');
CREATE TABLE IF NOT EXISTS "base_claims" (
    position INTEGER PRIMARY KEY,
    companyId TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    "holder" TEXT NOT NULL DEFAULT '',
    UNIQUE (companyId, id)
  ) STRICT;
CREATE TABLE IF NOT EXISTS "base_counters" (
    position INTEGER PRIMARY KEY,
    companyId TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    "next" TEXT NOT NULL DEFAULT '1',
    UNIQUE (companyId, id)
  ) STRICT;
INSERT INTO base_counters VALUES(1,'acme','invoices.invoices',3,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','1004');
INSERT INTO base_counters VALUES(2,'acme','pipeline.quotes',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','1002');
CREATE TABLE IF NOT EXISTS "base_receipts" (
    position INTEGER PRIMARY KEY,
    companyId TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    "operation" TEXT NOT NULL DEFAULT '',
    "result" TEXT NOT NULL DEFAULT 'null',
    "sent" TEXT NOT NULL DEFAULT '',
    "did" TEXT NOT NULL DEFAULT 'null',
    UNIQUE (companyId, id)
  ) STRICT;
CREATE TABLE IF NOT EXISTS "base_costs" (
    position INTEGER PRIMARY KEY,
    companyId TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT '',
    "yearlyCents" INTEGER NOT NULL DEFAULT 0,
    UNIQUE (companyId, id)
  ) STRICT;
CREATE TABLE IF NOT EXISTS "pipeline_deals" (
    position INTEGER PRIMARY KEY,
    companyId TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "customerId" TEXT NOT NULL DEFAULT '',
    "ownerId" TEXT NOT NULL DEFAULT '',
    "notes" TEXT NOT NULL DEFAULT '',
    "lines" TEXT NOT NULL DEFAULT '[]',
    "discountPercent" INTEGER NOT NULL DEFAULT 0,
    "billing" TEXT NOT NULL DEFAULT 'fixed',
    "stage" TEXT NOT NULL DEFAULT 'new',
    "quoteNumber" TEXT NOT NULL DEFAULT '',
    "taxPercent" INTEGER NOT NULL DEFAULT 0,
    "discountState" TEXT NOT NULL DEFAULT 'none',
    "sentOn" TEXT DEFAULT null,
    "validUntil" TEXT DEFAULT null,
    "closedOn" TEXT DEFAULT null,
    "lostReason" TEXT NOT NULL DEFAULT '',
    "jobId" TEXT DEFAULT null,
    UNIQUE (companyId, id)
  ) STRICT;
INSERT INTO pipeline_deals VALUES(1,'acme','tkfm0kkh6wc8ac1svptw',3,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','New lights','63pgbymq10ey4k2dq8z4','a5tsd15rvwh6qxe8xekw','','[{"description":"Lights","quantity":200,"unitCents":10000,"taxable":true}]',0,'fixed','quoted','Q-1001',800,'none','2026-03-10','2026-04-09',NULL,'',NULL);
INSERT INTO pipeline_deals VALUES(2,'acme','1thefc02p8j94y1kcjnv',2,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','Not sent yet','63pgbymq10ey4k2dq8z4','a5tsd15rvwh6qxe8xekw','','[{"description":"Lights","quantity":200,"unitCents":10000,"taxable":true}]',0,'fixed','new','',800,'none',NULL,NULL,NULL,'',NULL);
CREATE TABLE IF NOT EXISTS "scheduling_visits" (
    position INTEGER PRIMARY KEY,
    companyId TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    "jobId" TEXT NOT NULL DEFAULT '',
    "personId" TEXT NOT NULL DEFAULT '',
    "day" TEXT NOT NULL DEFAULT '',
    "start" TEXT NOT NULL DEFAULT '',
    "end" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "state" TEXT NOT NULL DEFAULT 'booked',
    "reason" TEXT NOT NULL DEFAULT '',
    UNIQUE (companyId, id)
  ) STRICT;
CREATE TABLE IF NOT EXISTS "time_entries" (
    position INTEGER PRIMARY KEY,
    companyId TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    "jobId" TEXT NOT NULL DEFAULT '',
    "day" TEXT NOT NULL DEFAULT '',
    "hours" INTEGER NOT NULL DEFAULT 100,
    "note" TEXT NOT NULL DEFAULT '',
    "personId" TEXT NOT NULL DEFAULT '',
    "enteredBy" TEXT NOT NULL DEFAULT '',
    "state" TEXT NOT NULL DEFAULT 'waiting',
    "charge" INTEGER NOT NULL DEFAULT 1,
    "rateCents" INTEGER DEFAULT null,
    "approvedBy" TEXT DEFAULT null,
    "reason" TEXT NOT NULL DEFAULT '',
    UNIQUE (companyId, id)
  ) STRICT;
CREATE TABLE IF NOT EXISTS "expenses_costs" (
    position INTEGER PRIMARY KEY,
    companyId TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "paidTo" TEXT NOT NULL DEFAULT '',
    "day" TEXT NOT NULL DEFAULT '',
    "amountCents" INTEGER NOT NULL DEFAULT 0,
    "paidWith" TEXT NOT NULL DEFAULT 'own',
    "jobId" TEXT DEFAULT null,
    "charge" INTEGER NOT NULL DEFAULT 0,
    "personId" TEXT NOT NULL DEFAULT '',
    "photoId" TEXT DEFAULT null,
    "state" TEXT NOT NULL DEFAULT 'waiting',
    "decidedBy" TEXT DEFAULT null,
    "answer" TEXT NOT NULL DEFAULT '',
    "paidBackOn" TEXT DEFAULT null,
    "paidBackBy" TEXT DEFAULT null,
    UNIQUE (companyId, id)
  ) STRICT;
CREATE TABLE IF NOT EXISTS "expenses_photos" (
    position INTEGER PRIMARY KEY,
    companyId TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    "photo" TEXT NOT NULL DEFAULT '',
    UNIQUE (companyId, id)
  ) STRICT;
CREATE TABLE IF NOT EXISTS "approvals_requests" (
    position INTEGER PRIMARY KEY,
    companyId TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT '',
    "amountCents" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL DEFAULT '',
    "sums" TEXT NOT NULL DEFAULT '[]',
    "about" TEXT DEFAULT null,
    "askedBy" TEXT NOT NULL DEFAULT '',
    "askedOn" TEXT NOT NULL DEFAULT '',
    "state" TEXT NOT NULL DEFAULT 'waiting',
    "decidedBy" TEXT DEFAULT null,
    "decidedOn" TEXT DEFAULT null,
    "answer" TEXT NOT NULL DEFAULT '',
    UNIQUE (companyId, id)
  ) STRICT;
CREATE TABLE IF NOT EXISTS "invoices_invoices" (
    position INTEGER PRIMARY KEY,
    companyId TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    "lines" TEXT NOT NULL DEFAULT '[]',
    "dueDays" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT NOT NULL DEFAULT '',
    "customerId" TEXT NOT NULL DEFAULT '',
    "jobId" TEXT DEFAULT null,
    "state" TEXT NOT NULL DEFAULT 'draft',
    "number" TEXT NOT NULL DEFAULT '',
    "sentOn" TEXT DEFAULT null,
    "dueOn" TEXT DEFAULT null,
    "toName" TEXT NOT NULL DEFAULT '',
    "toContact" TEXT NOT NULL DEFAULT '',
    "toAddress" TEXT NOT NULL DEFAULT '',
    "taxName" TEXT NOT NULL DEFAULT '',
    "taxPercent" INTEGER NOT NULL DEFAULT 0,
    "terms" TEXT NOT NULL DEFAULT '',
    UNIQUE (companyId, id)
  ) STRICT;
INSERT INTO invoices_invoices VALUES(1,'acme','fzaftd0q5mh298zfvb3c',4,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','[{"description":"Labor","quantity":150,"unitCents":9500,"taxable":true,"workRef":null,"jobId":null,"taxPercent":null}]',14,'','63pgbymq10ey4k2dq8z4',NULL,'sent','INV-1001','2026-03-10','2026-03-24','First Customer','','','Sales tax',800,'Please include the invoice number with your payment.');
INSERT INTO invoices_invoices VALUES(2,'acme','2wbyt8n3g69s07t64p9t',3,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','[{"description":"Labor","quantity":150,"unitCents":9500,"taxable":true,"workRef":null,"jobId":null,"taxPercent":null}]',14,'','63pgbymq10ey4k2dq8z4',NULL,'sent','INV-1002','2026-03-10','2026-03-24','First Customer','','','Sales tax',800,'Please include the invoice number with your payment.');
INSERT INTO invoices_invoices VALUES(3,'acme','t8a9afzh8kxqwptg13fy',4,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','[{"description":"Labor","quantity":150,"unitCents":9500,"taxable":true,"workRef":null,"jobId":null,"taxPercent":null}]',14,'','63pgbymq10ey4k2dq8z4',NULL,'void','INV-1003','2026-03-10','2026-03-24','First Customer','','','Sales tax',800,'Please include the invoice number with your payment.');
INSERT INTO invoices_invoices VALUES(4,'acme','r141ra0nr0jttkq11dzb',2,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z','[{"description":"Labor","quantity":150,"unitCents":9500,"taxable":true,"workRef":null,"jobId":null,"taxPercent":null}]',14,'','63pgbymq10ey4k2dq8z4',NULL,'draft','',NULL,NULL,'','','','',0,'');
CREATE TABLE IF NOT EXISTS "invoices_payments" (
    position INTEGER PRIMARY KEY,
    companyId TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL DEFAULT 0,
    "paidOn" TEXT NOT NULL DEFAULT '',
    "method" TEXT NOT NULL DEFAULT 'transfer',
    "note" TEXT NOT NULL DEFAULT '',
    "invoiceId" TEXT NOT NULL DEFAULT '',
    "undoes" TEXT DEFAULT null,
    UNIQUE (companyId, id)
  ) STRICT;
INSERT INTO invoices_payments VALUES(1,'acme','02xers7m8ewken9w5kte',1,'2026-03-10T14:00:00.000Z','2026-03-10T14:00:00.000Z',15390,'2026-03-10','check','','fzaftd0q5mh298zfvb3c',NULL);
CREATE TABLE IF NOT EXISTS "inventory_parts" (
    position INTEGER PRIMARY KEY,
    companyId TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "code" TEXT NOT NULL DEFAULT '',
    "unit" TEXT NOT NULL DEFAULT 'each',
    "warnAt" INTEGER NOT NULL DEFAULT 0,
    "orderSize" INTEGER NOT NULL DEFAULT 100,
    "costCents" INTEGER NOT NULL DEFAULT 0,
    "priceCents" INTEGER NOT NULL DEFAULT 0,
    "taxable" INTEGER NOT NULL DEFAULT 1,
    "active" INTEGER NOT NULL DEFAULT 1,
    UNIQUE (companyId, id)
  ) STRICT;
CREATE TABLE IF NOT EXISTS "inventory_moves" (
    position INTEGER PRIMARY KEY,
    companyId TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    "partId" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL DEFAULT 'used',
    "change" INTEGER NOT NULL DEFAULT 100,
    "day" TEXT NOT NULL DEFAULT '',
    "personId" TEXT NOT NULL DEFAULT '',
    "jobId" TEXT DEFAULT null,
    "orderId" TEXT DEFAULT null,
    "unitCents" INTEGER NOT NULL DEFAULT 0,
    "taxable" INTEGER NOT NULL DEFAULT 0,
    "charge" INTEGER NOT NULL DEFAULT 1,
    "extra" INTEGER NOT NULL DEFAULT 0,
    "undone" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT NOT NULL DEFAULT '',
    UNIQUE (companyId, id)
  ) STRICT;
CREATE TABLE IF NOT EXISTS "inventory_orders" (
    position INTEGER PRIMARY KEY,
    companyId TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    "partId" TEXT NOT NULL DEFAULT '',
    "quantity" INTEGER NOT NULL DEFAULT 100,
    "unitCents" INTEGER NOT NULL DEFAULT 0,
    "askedBy" TEXT NOT NULL DEFAULT '',
    "state" TEXT NOT NULL DEFAULT 'waiting',
    "decidedBy" TEXT DEFAULT null,
    "answer" TEXT NOT NULL DEFAULT '',
    UNIQUE (companyId, id)
  ) STRICT;
CREATE TABLE IF NOT EXISTS "renewals_contracts" (
    position INTEGER PRIMARY KEY,
    companyId TEXT NOT NULL, id TEXT NOT NULL, version INTEGER NOT NULL,
    createdAt TEXT NOT NULL, updatedAt TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL DEFAULT 'software',
    "costCents" INTEGER NOT NULL DEFAULT 0,
    "termMonths" INTEGER NOT NULL DEFAULT 12,
    "renewsOn" TEXT NOT NULL DEFAULT '',
    "noticeDays" INTEGER NOT NULL DEFAULT 0,
    "autoRenews" INTEGER NOT NULL DEFAULT 1,
    "howToCancel" TEXT NOT NULL DEFAULT '',
    "dayOfMonth" INTEGER NOT NULL DEFAULT 0,
    "state" TEXT NOT NULL DEFAULT 'active',
    "endsOn" TEXT DEFAULT null,
    "reason" TEXT NOT NULL DEFAULT '',
    UNIQUE (companyId, id)
  ) STRICT;
CREATE INDEX "base_jobs_customerId" ON "base_jobs" (companyId, "customerId");
CREATE INDEX "base_jobs_sourceRef" ON "base_jobs" (companyId, "sourceRef");
CREATE INDEX "base_history_ref" ON "base_history" (companyId, "ref");
CREATE INDEX "base_history_personId" ON "base_history" (companyId, "personId");
CREATE INDEX "base_claims_holder" ON "base_claims" (companyId, "holder");
CREATE INDEX "base_receipts_operation" ON "base_receipts" (companyId, "operation");
CREATE INDEX "pipeline_deals_customerId" ON "pipeline_deals" (companyId, "customerId");
CREATE INDEX "pipeline_deals_ownerId" ON "pipeline_deals" (companyId, "ownerId");
CREATE INDEX "pipeline_deals_jobId" ON "pipeline_deals" (companyId, "jobId");
CREATE INDEX "scheduling_visits_jobId" ON "scheduling_visits" (companyId, "jobId");
CREATE INDEX "scheduling_visits_personId" ON "scheduling_visits" (companyId, "personId");
CREATE INDEX "time_entries_jobId" ON "time_entries" (companyId, "jobId");
CREATE INDEX "time_entries_personId" ON "time_entries" (companyId, "personId");
CREATE INDEX "time_entries_enteredBy" ON "time_entries" (companyId, "enteredBy");
CREATE INDEX "time_entries_approvedBy" ON "time_entries" (companyId, "approvedBy");
CREATE INDEX "expenses_costs_jobId" ON "expenses_costs" (companyId, "jobId");
CREATE INDEX "expenses_costs_personId" ON "expenses_costs" (companyId, "personId");
CREATE INDEX "expenses_costs_photoId" ON "expenses_costs" (companyId, "photoId");
CREATE INDEX "expenses_costs_decidedBy" ON "expenses_costs" (companyId, "decidedBy");
CREATE INDEX "expenses_costs_paidBackBy" ON "expenses_costs" (companyId, "paidBackBy");
CREATE INDEX "approvals_requests_about" ON "approvals_requests" (companyId, "about");
CREATE INDEX "approvals_requests_askedBy" ON "approvals_requests" (companyId, "askedBy");
CREATE INDEX "approvals_requests_decidedBy" ON "approvals_requests" (companyId, "decidedBy");
CREATE INDEX "invoices_invoices_customerId" ON "invoices_invoices" (companyId, "customerId");
CREATE INDEX "invoices_invoices_jobId" ON "invoices_invoices" (companyId, "jobId");
CREATE INDEX "invoices_payments_invoiceId" ON "invoices_payments" (companyId, "invoiceId");
CREATE INDEX "invoices_payments_undoes" ON "invoices_payments" (companyId, "undoes");
CREATE INDEX "inventory_moves_partId" ON "inventory_moves" (companyId, "partId");
CREATE INDEX "inventory_moves_personId" ON "inventory_moves" (companyId, "personId");
CREATE INDEX "inventory_moves_jobId" ON "inventory_moves" (companyId, "jobId");
CREATE INDEX "inventory_moves_orderId" ON "inventory_moves" (companyId, "orderId");
CREATE INDEX "inventory_orders_partId" ON "inventory_orders" (companyId, "partId");
CREATE INDEX "inventory_orders_askedBy" ON "inventory_orders" (companyId, "askedBy");
CREATE INDEX "inventory_orders_decidedBy" ON "inventory_orders" (companyId, "decidedBy");
CREATE TRIGGER history_no_change BEFORE UPDATE ON base_history
    BEGIN SELECT RAISE(ABORT, 'History cannot be changed'); END;
CREATE TRIGGER history_no_delete BEFORE DELETE ON base_history
    BEGIN SELECT RAISE(ABORT, 'History cannot be deleted'); END;
COMMIT;
