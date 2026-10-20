CREATE TABLE faculties (
    id   UUID PRIMARY KEY,
    name VARCHAR(150) NOT NULL UNIQUE
);

CREATE TABLE degrees (
    id         UUID PRIMARY KEY,
    name       VARCHAR(150) NOT NULL,
    faculty_id UUID NOT NULL REFERENCES faculties (id),
    CONSTRAINT uq_degree_name_per_faculty UNIQUE (name, faculty_id)
);

CREATE TABLE batches (
    id        UUID PRIMARY KEY,
    name      VARCHAR(100) NOT NULL,
    year      VARCHAR(4)   NOT NULL,
    degree_id UUID NOT NULL REFERENCES degrees (id),
    CONSTRAINT uq_batch_name_per_degree UNIQUE (name, degree_id)
);
