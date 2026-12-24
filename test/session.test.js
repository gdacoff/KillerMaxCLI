import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SessionManager, generateSemanticTitle } from '../src/session/manager.js';

test('generateSemanticTitle accurately detects task domains', () => {
  // Minecraft NeoForge domain
  assert.equal(
    generateSemanticTitle('Создай мод для Minecraft 1.21 NeoForge с кастомным мечом'),
    'Разработка мода Minecraft (NeoForge)'
  );
  assert.equal(
    generateSemanticTitle('Нужно написать mixin для Spigot сервера'),
    'Разработка мода Minecraft (NeoForge)'
  );

  // Android firmware domain
  assert.equal(
    generateSemanticTitle('Помоги скомпилировать кастомный kernel для Android и собрать TWRP recovery'),
    'Прошивка и кастомизация Android'
  );
  assert.equal(
    generateSemanticTitle('Как прошить magisk через fastboot на телефон?'),
    'Прошивка и кастомизация Android'
  );

  // Frontend domain
  assert.equal(
    generateSemanticTitle('Напиши лендинг на React с Tailwind CSS и микроанимациями'),
    'Веб-приложение и Frontend'
  );

  // Backend domain
  assert.equal(
    generateSemanticTitle('Спроектируй REST API на Express с базой данных PostgreSQL и Prisma'),
    'Бэкенд-сервисы и API'
  );

  // Game dev domain
  assert.equal(
    generateSemanticTitle('Разработай физику прыжка в игре на Godot'),
    'Разработка игры и механик'
  );

  // DevOps domain
  assert.equal(
    generateSemanticTitle('Настрой CI/CD пайплайн в Docker и Kubernetes деплой'),
    'DevOps и инфраструктура'
  );

  // Security domain
  assert.equal(
    generateSemanticTitle('Проведи аудит безопасности и проверь уязвимости CVE'),
    'Аудит безопасности и защита'
  );

  // CLI domain
  assert.equal(
    generateSemanticTitle('Напиши консольную утилиту для терминала'),
    'Разработка CLI-инструментов'
  );

  // Fallback domain
  assert.equal(
    generateSemanticTitle('Напиши скрипт для парсинга котировок валют'),
    'Скрипт для парсинга котировок валют'
  );
});

test('SessionManager manages lifecycle: create, save, get, list, append, delete', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kil-sess-test-'));

  try {
    const manager = new SessionManager({ workspacePath: tmpDir, globalDir: path.join(tmpDir, "global") });

    // 1. Create sessions
    const s1 = manager.createSession({ prompt: 'Сделай мод для Minecraft NeoForge' });
    assert.ok(s1.id);
    assert.equal(s1.title, 'Разработка мода Minecraft (NeoForge)');
    assert.equal(s1.messages.length, 1);
    assert.equal(s1.messages[0].role, 'user');

    const s2 = manager.createSession({ prompt: 'Собери TWRP recovery для Android телефона' });
    assert.ok(s2.id);
    assert.equal(s2.title, 'Прошивка и кастомизация Android');

    // 2. List sessions
    const list = manager.listSessions();
    assert.equal(list.length, 2);
    assert.equal(list[0].id, s2.id); // Most recent first

    // 3. Get last session
    const last = manager.getLastSession();
    assert.ok(last);
    assert.equal(last.id, s2.id);

    // 4. Append message
    const updated = manager.appendMessage(s1.id, {
      role: 'assistant',
      author: 'Team',
      content: 'Мод успешно сгенерирован и протестирован.',
    });
    assert.equal(updated.messages.length, 2);
    assert.equal(updated.messages[1].role, 'assistant');
    assert.equal(updated.messages[1].content, 'Мод успешно сгенерирован и протестирован.');

    // 5. Verify persistence
    const reloaded = manager.getSession(s1.id);
    assert.equal(reloaded.messages.length, 2);

    // 6. Delete session
    const delRes = manager.deleteSession(s2.id);
    assert.equal(delRes, true);
    assert.equal(manager.listSessions().length, 1);
    assert.equal(manager.getSession(s2.id), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
