-- V8 approved by the team for T8B; earlier migration slots are left untouched.
-- Requires btree_gist to be available and the migration role to have extension privileges.
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE facilities (
    id UUID PRIMARY KEY,
    name VARCHAR(150) NOT NULL CHECK (length(trim(name)) > 0),
    location VARCHAR(255) NOT NULL CHECK (length(trim(location)) > 0),
    description VARCHAR(2000),
    capacity INTEGER NOT NULL CHECK (capacity > 0),
    faculty_id UUID NOT NULL REFERENCES faculties(id),
    active BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE INDEX idx_facilities_faculty ON facilities(faculty_id);

CREATE TABLE facility_bookings (
    id UUID PRIMARY KEY,
    facility_id UUID NOT NULL REFERENCES facilities(id),
    requester_id UUID NOT NULL REFERENCES users(id),
    reviewer_id UUID REFERENCES users(id),
    purpose VARCHAR(2000) NOT NULL CHECK (length(trim(purpose)) > 0),
    start_time TIMESTAMPTZ NOT NULL,
    end_time TIMESTAMPTZ NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    reviewed_at TIMESTAMPTZ,
    CONSTRAINT ck_facility_booking_range CHECK (
        isfinite(start_time) AND isfinite(end_time) AND start_time < end_time),
    CONSTRAINT ck_facility_booking_status CHECK (status IN ('PENDING','APPROVED','REJECTED','CANCELLED')),
    CONSTRAINT ck_facility_booking_review CHECK (
        ((reviewer_id IS NULL AND reviewed_at IS NULL) OR (reviewer_id IS NOT NULL AND reviewed_at IS NOT NULL))
        AND (status NOT IN ('APPROVED','REJECTED') OR reviewer_id IS NOT NULL)
        AND (status <> 'PENDING' OR reviewer_id IS NULL)),
    CONSTRAINT ex_facility_bookings_approved_overlap EXCLUDE USING gist (
        facility_id WITH =,
        tstzrange(start_time, end_time, '[)') WITH &&
    ) WHERE (status = 'APPROVED')
);
CREATE INDEX idx_facility_bookings_requester ON facility_bookings(requester_id, created_at DESC);
CREATE INDEX idx_facility_bookings_pending ON facility_bookings(facility_id, created_at) WHERE status = 'PENDING';
