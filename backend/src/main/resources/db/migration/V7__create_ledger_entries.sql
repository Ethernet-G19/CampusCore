-- Ticket 7: append-only ledger entries and receipt references.
CREATE TABLE ledger_entries (
    id                  UUID           PRIMARY KEY,
    scope               VARCHAR(20)    NOT NULL,
    faculty_id          UUID           NOT NULL,
    batch_id            UUID,
    type                VARCHAR(20)    NOT NULL,
    amount              NUMERIC(14, 2) NOT NULL,
    category            VARCHAR(100)   NOT NULL,
    description         TEXT           NOT NULL,
    transaction_date    DATE           NOT NULL,
    receipt_storage_key VARCHAR(512),
    created_by          UUID           NOT NULL,
    created_at          TIMESTAMPTZ    NOT NULL,
    reverses_entry_id   UUID,

    CONSTRAINT fk_ledger_faculty FOREIGN KEY (faculty_id) REFERENCES faculties (id) ON DELETE RESTRICT,
    CONSTRAINT fk_ledger_batch FOREIGN KEY (batch_id) REFERENCES batches (id) ON DELETE RESTRICT,
    CONSTRAINT fk_ledger_creator FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE RESTRICT,
    CONSTRAINT fk_ledger_reversed_entry FOREIGN KEY (reverses_entry_id) REFERENCES ledger_entries (id) ON DELETE RESTRICT,
    CONSTRAINT ck_ledger_scope CHECK (scope IN ('FACULTY', 'BATCH')),
    CONSTRAINT ck_ledger_scope_batch CHECK (
        (scope = 'FACULTY' AND batch_id IS NULL) OR (scope = 'BATCH' AND batch_id IS NOT NULL)
    ),
    CONSTRAINT ck_ledger_type CHECK (type IN ('INCOME', 'EXPENSE')),
    CONSTRAINT ck_ledger_amount CHECK (amount > 0 AND amount <> 'NaN'::numeric),
    CONSTRAINT ck_ledger_category CHECK (length(btrim(category)) > 0),
    CONSTRAINT ck_ledger_description CHECK (length(btrim(description)) > 0),
    CONSTRAINT ck_ledger_receipt_key CHECK (receipt_storage_key IS NULL OR length(btrim(receipt_storage_key)) > 0),
    CONSTRAINT ck_ledger_no_self_reversal CHECK (reverses_entry_id IS NULL OR reverses_entry_id <> id),
    CONSTRAINT uq_ledger_reversed_entry UNIQUE (reverses_entry_id)
);

CREATE INDEX idx_ledger_faculty_date
    ON ledger_entries (faculty_id, transaction_date DESC, id DESC)
    WHERE scope = 'FACULTY' AND batch_id IS NULL;

CREATE INDEX idx_ledger_batch_date
    ON ledger_entries (faculty_id, batch_id, transaction_date DESC, id DESC)
    WHERE scope = 'BATCH';
