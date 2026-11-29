'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const departments = [
  'Бухгалтерия', 'ИТ-отдел', 'Маркетинг', 'Отдел продаж',
  'Производство', 'Склад и логистика', 'Администрация'
];
const positions = [
  'Бухгалтер', 'Инженер', 'Логист', 'Менеджер по продажам',
  'Маркетолог', 'Оператор', 'Программист', 'Тестировщик'
];

function openDatabase(filename = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'employees.sqlite')) {
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  db.exec(`
    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE
    );
    CREATE TABLE IF NOT EXISTS positions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE
    );
    CREATE TABLE IF NOT EXISTS employees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      last_name TEXT NOT NULL,
      first_name TEXT NOT NULL,
      middle_name TEXT NOT NULL DEFAULT '',
      birth_date TEXT NOT NULL,
      passport_number TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL,
      department_id INTEGER NOT NULL REFERENCES departments(id),
      position_id INTEGER NOT NULL REFERENCES positions(id),
      salary INTEGER NOT NULL CHECK (salary > 0),
      hire_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'dismissed')),
      dismissed_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_employees_name ON employees(last_name, first_name, middle_name);
    CREATE INDEX IF NOT EXISTS idx_employees_department ON employees(department_id);
    CREATE INDEX IF NOT EXISTS idx_employees_position ON employees(position_id);
    CREATE INDEX IF NOT EXISTS idx_employees_status ON employees(status);
  `);

  const addDepartment = db.prepare('INSERT OR IGNORE INTO departments(name) VALUES (?)');
  departments.forEach(name => addDepartment.run(name));
  const addPosition = db.prepare('INSERT OR IGNORE INTO positions(name) VALUES (?)');
  positions.forEach(name => addPosition.run(name));

  if (db.prepare('SELECT COUNT(*) AS count FROM employees').get().count === 0) seed(db);
  migrateDemoEmails(db);
  return db;
}

function migrateDemoEmails(db) {
  // Update only the original demo placeholders; never overwrite a user-entered address.
  const demoEmails = [
    ['Орлова','Мария','m.orlova94.583@mail.ru'],
    ['Соколов','Дмитрий','d.sokolov88.261@yandex.ru'],
    ['Крылова','Анна','a.krylova97.940@Gmail.ru'],
    ['Морозов','Алексей','a.morozov85.725@mail.ru'],
    ['Волкова','Екатерина','e.volkova92.418@yandex.ru'],
    ['Зайцев','Илья','i.zaitsev90.857@Gmail.ru'],
    ['Фёдорова','Полина','p.fedorova98.092@mail.ru'],
    ['Никитин','Роман','r.nikitin87.691@yandex.ru'],
    ['Белова','Софья','s.belova95.174@Gmail.ru'],
    ['Громов','Николай','n.gromov82.836@mail.ru'],
    ['Ершова','Алина','a.ershova93.305@yandex.ru'],
    ['Данилов','Павел','p.danilov91.582@Gmail.ru']
  ];
  const update = db.prepare(`UPDATE employees SET email = ?, updated_at = CURRENT_TIMESTAMP
    WHERE last_name = ? AND first_name = ? AND lower(email) LIKE '%@example.test'`);
  for (const [lastName, firstName, email] of demoEmails) update.run(email, lastName, firstName);
}

function seed(db) {
  // Entirely fictional sample rows for the screenshot-like first view.
  // No real passport, phone, email or home address is used here.
  const departmentId = db.prepare('SELECT id FROM departments WHERE name = ?');
  const positionId = db.prepare('SELECT id FROM positions WHERE name = ?');
  const insert = db.prepare(`INSERT INTO employees
    (last_name, first_name, middle_name, birth_date, passport_number, phone, email, address,
     department_id, position_id, salary, hire_date, status, dismissed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const rows = [
    ['Орлова','Мария','Андреевна','1994-03-16','77 19 583742','+7 (901) 052-70-89','m.orlova94.583@mail.ru','Москва, ул. Учебная, д. 1','Отдел продаж','Менеджер по продажам',92000,'2021-06-14','active',null],
    ['Соколов','Дмитрий','Игоревич','1988-11-02','50 08 261935','+7 (916) 102-51-47','d.sokolov88.261@yandex.ru','Казань, ул. Примерная, д. 2','ИТ-отдел','Программист',145000,'2019-02-11','active',null],
    ['Крылова','Анна','Павловна','1997-07-24','71 26 940581','+7 (925) 248-72-59','a.krylova97.940@Gmail.ru','Тула, ул. Учебная, д. 3','Маркетинг','Маркетолог',88000,'2022-09-05','active',null],
    ['Морозов','Алексей','Сергеевич','1985-01-19','16 34 725809','+7 (903) 762-05-65','a.morozov85.725@mail.ru','Самара, ул. Примерная, д. 4','Бухгалтерия','Бухгалтер',103000,'2017-04-03','active',null],
    ['Волкова','Екатерина','Романовна','1992-09-08','92 07 418263','+7 (927) 960-73-24','e.volkova92.418@yandex.ru','Пермь, ул. Учебная, д. 5','Отдел продаж','Менеджер по продажам',97000,'2020-12-01','active',null],
    ['Зайцев','Илья','Максимович','1990-05-30','64 21 857394','+7 (985) 079-08-44','i.zaitsev90.857@Gmail.ru','Омск, ул. Примерная, д. 6','Склад и логистика','Логист',81000,'2018-08-20','active',null],
    ['Фёдорова','Полина','Олеговна','1998-12-12','38 15 092746','+7 (999) 862-64-93','p.fedorova98.092@mail.ru','Тверь, ул. Учебная, д. 7','Администрация','Оператор',79000,'2023-01-16','active',null],
    ['Никитин','Роман','Владимирович','1987-04-04','23 40 691582','+7 (912) 886-73-81','r.nikitin87.691@yandex.ru','Пенза, ул. Примерная, д. 8','Производство','Инженер',118000,'2016-10-10','active',null],
    ['Белова','Софья','Денисовна','1995-06-26','86 32 174905','+7 (921) 599-26-94','s.belova95.174@Gmail.ru','Курск, ул. Учебная, д. 9','ИТ-отдел','Тестировщик',112000,'2021-03-22','active',null],
    ['Громов','Николай','Петрович','1982-02-14','54 09 836217','+7 (950) 938-25-32','n.gromov82.836@mail.ru','Рязань, ул. Примерная, д. 10','Бухгалтерия','Бухгалтер',99000,'2015-05-18','dismissed','2026-02-10'],
    ['Ершова','Алина','Викторовна','1993-10-09','41 27 305968','+7 (963) 789-43-29','a.ershova93.305@yandex.ru','Липецк, ул. Учебная, д. 11','Маркетинг','Маркетолог',86000,'2019-07-01','active',null],
    ['Данилов','Павел','Артёмович','1991-08-17','69 13 582074','+7 (904) 148-19-21','p.danilov91.582@Gmail.ru','Воронеж, ул. Примерная, д. 12','Отдел продаж','Менеджер по продажам',94000,'2020-03-12','dismissed','2025-11-30']
  ];
  const insertMany = db.prepare('BEGIN');
  insertMany.run();
  try {
    for (const row of rows) {
      const dep = departmentId.get(row[8]).id;
      const pos = positionId.get(row[9]).id;
      insert.run(...row.slice(0, 8), dep, pos, ...row.slice(10));
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

module.exports = { openDatabase, departments, positions };
