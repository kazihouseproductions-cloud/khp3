-- Singleton for this installation. An expired pulse by itself does not prove a child has exited.
CREATE TABLE ops.compute_slot (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 epoch bigint NOT NULL DEFAULT 0 CHECK(epoch>=0),
 kind text CHECK(kind IN ('preview','inspection','embedding','text_image','reference_image')),
 pulse timestamptz, until_at timestamptz,
 CHECK ((kind IS NULL)=(pulse IS NULL) AND (kind IS NULL)=(until_at IS NULL))
);
INSERT INTO ops.compute_slot DEFAULT VALUES;
GRANT SELECT, UPDATE(epoch,kind,pulse,until_at) ON ops.compute_slot TO khp_worker;
GRANT SELECT(kind,pulse,until_at) ON ops.compute_slot TO khp_api;
ALTER TABLE ops.worker_contact ADD COLUMN capacity text NOT NULL DEFAULT 'unmeasured'
 CHECK(capacity IN ('unmeasured','low','embedding','text_image','reference_image'));
GRANT UPDATE(capacity) ON ops.worker_contact TO khp_worker;
