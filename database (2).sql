-- =====================================================
--  DSS : choix de spécialisation universitaire
--  Base de données MySQL / MariaDB (XAMPP, WAMP...)
-- =====================================================

CREATE DATABASE IF NOT EXISTS dss_specialization
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE dss_specialization;

-- Pour pouvoir relancer le script sans erreur
DROP TABLE IF EXISTS results;
DROP TABLE IF EXISTS evaluations;
DROP TABLE IF EXISTS criteria;
DROP TABLE IF EXISTS specializations;
DROP TABLE IF EXISTS students;

-- -----------------------------------------------------
-- 1) Étudiants
-- -----------------------------------------------------
CREATE TABLE students (
  id               INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  first_name       VARCHAR(60)   NOT NULL,
  last_name        VARCHAR(60)   NOT NULL,
  email            VARCHAR(120)  NOT NULL,
  general_average  DECIMAL(4,2)  NOT NULL,
  created_at       TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_students_email (email),
  CONSTRAINT chk_average CHECK (general_average BETWEEN 0 AND 20)
) ENGINE=InnoDB;

-- -----------------------------------------------------
-- 2) Spécialisations (alternatives)
-- -----------------------------------------------------
CREATE TABLE specializations (
  id    INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  code  VARCHAR(10)   NOT NULL,
  name  VARCHAR(120)  NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_spec_code (code),
  UNIQUE KEY uq_spec_name (name)
) ENGINE=InnoDB;

-- -----------------------------------------------------
-- 3) Critères + poids + type (maximiser / minimiser)
-- -----------------------------------------------------
CREATE TABLE criteria (
  id      INT UNSIGNED             NOT NULL AUTO_INCREMENT,
  name    VARCHAR(120)             NOT NULL,
  type    ENUM('maximize','minimize') NOT NULL DEFAULT 'maximize',
  weight  DECIMAL(4,2)             NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_criteria_name (name),
  CONSTRAINT chk_weight CHECK (weight BETWEEN 0 AND 1)
) ENGINE=InnoDB;

-- -----------------------------------------------------
-- 4) Évaluations : note (1 à 10) d'une spécialisation
--    pour un critère, donnée pour un étudiant
-- -----------------------------------------------------
CREATE TABLE evaluations (
  id                 INT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id         INT UNSIGNED NOT NULL,
  specialization_id  INT UNSIGNED NOT NULL,
  criterion_id       INT UNSIGNED NOT NULL,
  score              TINYINT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_eval (student_id, specialization_id, criterion_id),
  CONSTRAINT chk_score CHECK (score BETWEEN 1 AND 10),
  CONSTRAINT fk_eval_student
    FOREIGN KEY (student_id)        REFERENCES students(id)        ON DELETE CASCADE,
  CONSTRAINT fk_eval_spec
    FOREIGN KEY (specialization_id) REFERENCES specializations(id) ON DELETE CASCADE,
  CONSTRAINT fk_eval_criterion
    FOREIGN KEY (criterion_id)      REFERENCES criteria(id)        ON DELETE CASCADE
) ENGINE=InnoDB;

-- -----------------------------------------------------
-- 5) Résultats calculés (Weighted Sum Model) : score, rang, égalité
-- -----------------------------------------------------
CREATE TABLE results (
  id                 INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  student_id         INT UNSIGNED  NOT NULL,
  specialization_id  INT UNSIGNED  NOT NULL,
  total_score        DECIMAL(6,4)  NOT NULL,
  rank_position      TINYINT UNSIGNED NOT NULL,
  is_tie             TINYINT    NOT NULL DEFAULT 0,
  calculated_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP
                                   ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_result (student_id, specialization_id),
  CONSTRAINT fk_res_student
    FOREIGN KEY (student_id)        REFERENCES students(id)        ON DELETE CASCADE,
  CONSTRAINT fk_res_spec
    FOREIGN KEY (specialization_id) REFERENCES specializations(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- =====================================================
--  Données de départ (selon l'énoncé du projet)
-- =====================================================
INSERT INTO specializations (code, name) VALUES
  ('P1', 'Artificial Intelligence'),
  ('P2', 'Cybersecurity'),
  ('P3', 'Data Science'),
  ('P4', 'Information Systems and Software Engineering');

INSERT INTO criteria (name, type, weight) VALUES
  ('Programming',                                   'maximize', 0.20),
  ('Mathematics',                                   'maximize', 0.15),
  ('Alignment with the student''s competencies',    'maximize', 0.20),
  ('Career opportunities',                          'maximize', 0.20),
  ('Difficulty',                                    'minimize', 0.10),
  ('Personal interest',                             'maximize', 0.15);

-- Étudiant de test
INSERT INTO students (first_name, last_name, email, general_average) VALUES
  ('Test', 'Student', 'test@student.dz', 14.50);

-- =====================================================
--  Vérification : la somme des poids doit être égale à 1
-- =====================================================
-- SELECT SUM(weight) AS total_weight FROM criteria;
