-- =============================================================================
-- Drive Clone — MySQL / MariaDB (phpMyAdmin)
-- =============================================================================
-- NOT compatible with manage_database.sql (that file is SQLite-only).
--
-- In phpMyAdmin:
--   1. Create or select a database (e.g. drive_clone)
--   2. Open the SQL tab
--   3. Paste and run this entire file
--
-- The Node app (server.js) uses SQLite by default. To use MySQL you must
-- change the backend to mysql2 — this file only sets up the database schema.
-- =============================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- Optional: create database first, then select it in phpMyAdmin instead
-- CREATE DATABASE IF NOT EXISTS drive_clone
--   CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
-- USE drive_clone;


-- =============================================================================
-- SECTION 1: RESET (uncomment to wipe all tables)
-- =============================================================================
/*
DROP TABLE IF EXISTS images;
DROP TABLE IF EXISTS folders;
DROP TABLE IF EXISTS villages;
DROP TABLE IF EXISTS cities;
DROP TABLE IF EXISTS states;
DROP TABLE IF EXISTS countries;
DROP TABLE IF EXISTS users;
*/

SET FOREIGN_KEY_CHECKS = 0;


-- =============================================================================
-- SECTION 2: SCHEMA (matches backend/db.js)
-- =============================================================================

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  password VARCHAR(255) NOT NULL,
  role ENUM('viewer', 'editor', 'super_admin') NOT NULL DEFAULT 'viewer',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS countries (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(255) NOT NULL,
  code VARCHAR(16) DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_countries_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS states (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(255) NOT NULL,
  country_id INT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_states_country_id (country_id),
  CONSTRAINT fk_states_country
    FOREIGN KEY (country_id) REFERENCES countries(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS cities (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(255) NOT NULL,
  state_id INT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_cities_state_id (state_id),
  CONSTRAINT fk_cities_state
    FOREIGN KEY (state_id) REFERENCES states(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS villages (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(255) NOT NULL,
  city_id INT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_villages_city_id (city_id),
  CONSTRAINT fk_villages_city
    FOREIGN KEY (city_id) REFERENCES cities(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS folders (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(255) NOT NULL,
  village_id INT UNSIGNED DEFAULT NULL,
  parent_id INT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_folders_village_id (village_id),
  KEY idx_folders_parent_id (parent_id),
  CONSTRAINT fk_folders_village
    FOREIGN KEY (village_id) REFERENCES villages(id) ON DELETE CASCADE,
  CONSTRAINT fk_folders_parent
    FOREIGN KEY (parent_id) REFERENCES folders(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS images (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(512) NOT NULL,
  original_name VARCHAR(512) NOT NULL,
  path VARCHAR(1024) DEFAULT NULL,
  data LONGBLOB DEFAULT NULL,
  mime_type VARCHAR(128) DEFAULT 'image/jpeg',
  size BIGINT UNSIGNED NOT NULL DEFAULT 0,
  folder_id INT UNSIGNED DEFAULT NULL,
  village_id INT UNSIGNED DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_images_folder_id (folder_id),
  KEY idx_images_village_id (village_id),
  KEY idx_images_created_at (created_at),
  CONSTRAINT fk_images_folder
    FOREIGN KEY (folder_id) REFERENCES folders(id) ON DELETE CASCADE,
  CONSTRAINT fk_images_village
    FOREIGN KEY (village_id) REFERENCES villages(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;


-- =============================================================================
-- SECTION 3: SEED DATA (idempotent)
-- =============================================================================

INSERT INTO users (name, email, password, role)
SELECT 'Super Admin', 'admin@drive.local',
  '$2b$10$JwWDshyc7P.IuFgI6nbEFeAEd1ojyNjyWEV8tvgU7fAfjqC8kOOPG',
  'super_admin'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = 'admin@drive.local');

INSERT INTO countries (name, code)
SELECT 'India', 'IN'
FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM countries WHERE name = 'India');

INSERT INTO states (name, country_id)
SELECT 'Rajasthan', (SELECT id FROM countries WHERE name = 'India' LIMIT 1)
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM states s
  INNER JOIN countries c ON c.id = s.country_id
  WHERE s.name = 'Rajasthan' AND c.name = 'India'
);

INSERT INTO cities (name, state_id)
SELECT 'Jaipur', (SELECT id FROM states WHERE name = 'Rajasthan' LIMIT 1)
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM cities ci
  INNER JOIN states s ON s.id = ci.state_id
  WHERE ci.name = 'Jaipur' AND s.name = 'Rajasthan'
);

INSERT INTO villages (name, city_id)
SELECT 'Kaladera', (SELECT id FROM cities WHERE name = 'Jaipur' LIMIT 1)
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM villages v
  INNER JOIN cities c ON c.id = v.city_id
  WHERE v.name = 'Kaladera' AND c.name = 'Jaipur'
);

INSERT INTO villages (name, city_id)
SELECT 'Chomu', (SELECT id FROM cities WHERE name = 'Jaipur' LIMIT 1)
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM villages v
  INNER JOIN cities c ON c.id = v.city_id
  WHERE v.name = 'Chomu' AND c.name = 'Jaipur'
);


-- =============================================================================
-- SECTION 4: USEFUL QUERIES (run separately in phpMyAdmin)
-- =============================================================================

-- Row counts:
-- SELECT 'users' AS t, COUNT(*) AS n FROM users
-- UNION ALL SELECT 'countries', COUNT(*) FROM countries
-- UNION ALL SELECT 'states', COUNT(*) FROM states
-- UNION ALL SELECT 'cities', COUNT(*) FROM cities
-- UNION ALL SELECT 'villages', COUNT(*) FROM villages
-- UNION ALL SELECT 'folders', COUNT(*) FROM folders
-- UNION ALL SELECT 'images', COUNT(*) FROM images;

-- Full location tree:
-- SELECT co.name AS country, s.name AS state, ci.name AS city, v.name AS village
-- FROM villages v
-- INNER JOIN cities ci ON ci.id = v.city_id
-- INNER JOIN states s ON s.id = ci.state_id
-- INNER JOIN countries co ON co.id = s.country_id
-- ORDER BY co.name, s.name, ci.name, v.name;

-- Default login: admin@drive.local / Admin@123
