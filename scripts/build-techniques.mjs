// Original offline teaching studies. Never calls a paid model or imports purchased media.
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { TECHNIQUES, TECHNIQUE_MODEL_GUIDANCE, techniqueExampleTimeline, techniquePrompt, ENGINE_VERSION } from '../dist/core/index.js';
import { ProjectStore, hashBytes, jsonBytes, probeMedia } from '../dist/local/index.js';
import { openFrameSession } from '../dist/local/render-host.js';
const { values } = parseArgs({ options: { ids: { type: 'string' }, output: { type: 'string', default: 'library/techniques' }, render: { type: 'boolean', default: false }, posters: { type: 'boolean', default: false } } });
const selected = values.ids ? values.ids.split(',').map(id => { const entry = TECHNIQUES.find(t => t.id === id); if (!entry) throw Error(`Unknown technique ${id}`); return entry; }) : TECHNIQUES;
const output = path.resolve(values.output), store = await new ProjectStore(path.resolve('.cache/technique-build-workspace')).init();
await mkdir(output, { recursive: true });
await writeFile(path.join(output, 'models.json'), jsonBytes({ checkedAt: '2026-11-04', source: 'Official model guides plus clearly labelled author recommendations; no provider adherence claim.', guidance: TECHNIQUE_MODEL_GUIDANCE }));
const first = await store.create(techniqueExampleTimeline(selected[0].id));
const session = await openFrameSession(store, await store.snapshot(first.id, first.revision));
const rendererSha256 = hashBytes(await readFile('dist/browser/renderer.js'));
try {
  for (const item of selected) {
    const started = Date.now(), directory = path.join(output, item.id), timeline = techniqueExampleTimeline(item.id), files = [];
    await mkdir(directory, { recursive: true });
    const save = async (name, data) => { await writeFile(path.join(directory, name), Buffer.isBuffer(data) || typeof data === 'string' ? data : jsonBytes(data)); files.push(name); };
    await session.page.evaluate(async timeline => { await window.__v4vKit.prepare(timeline, []); await document.fonts.ready; }, timeline);
    const samples = [], sampleFrames = [12, 48, 84];
    let report;
    if (values.render) {
      const ffmpeg = spawn(process.env.V4V_FFMPEG || 'ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-vcodec', 'png', '-framerate', '24', '-i', 'pipe:0', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'veryfast', '-movflags', '+faststart', path.join(directory, 'preview.mp4')], { stdio: ['pipe', 'ignore', 'pipe'] });
      let errors = ''; ffmpeg.stderr.on('data', value => errors += value.toString());
      const completed = new Promise((resolve, reject) => { ffmpeg.once('error', reject); ffmpeg.once('exit', code => code === 0 ? resolve() : reject(Error(`FFmpeg ${code}: ${errors}`))); });
      ffmpeg.stdin.on('error', () => {});
      completed.catch(() => {}); // Observe an early exit while frames are still being produced.
      try {
        for (let frame = 0; frame < 96; frame++) { const bytes = await session.frame(frame / 24); if (sampleFrames.includes(frame)) samples.push(bytes); if (!ffmpeg.stdin.write(bytes)) await Promise.race([once(ffmpeg.stdin, 'drain'), completed.then(() => { throw Error('Encoder exited before all frames were written.'); })]); }
        ffmpeg.stdin.end(); await completed;
      } catch (error) { ffmpeg.kill(); throw error; }
      files.push('preview.mp4'); report = await probeMedia(path.join(directory, 'preview.mp4'));
      if (report.kind !== 'video' || Math.abs(report.duration - 4) > 1 / 24 || report.width !== 640 || report.height !== 360 || report.hasAudio) throw Error(`${item.id}: bad preview probe`);
    } else {
      for (const frame of sampleFrames) samples.push(await session.frame(frame / 24));
      if (!values.posters) { report = await probeMedia(path.join(directory, 'preview.mp4')); files.push('preview.mp4'); }
    }
    await save('poster.png', samples[1]);
    const contact = await session.page.evaluate(async images => {
      const canvas = document.createElement('canvas'); canvas.width = 960; canvas.height = 180;
      const c = canvas.getContext('2d');
      for (let i = 0; i < images.length; i++) { const image = new Image(); image.src = `data:image/png;base64,${images[i]}`; await image.decode(); c.drawImage(image, i * 320, 0, 320, 180); }
      return canvas.toDataURL('image/png').split(',')[1];
    }, samples.map(bytes => bytes.toString('base64')));
    await save('contact-sheet.png', Buffer.from(contact, 'base64'));
    await save('technique.json', item); await save('example.json', timeline);
    await save('TECHNIQUE.md', `# ${item.nameUk} / ${item.name}\n\n${item.definitionUk}\n\nКоли: ${item.useUk}\n\nУникайте: ${item.avoidUk}\n\nVisual direction: ${item.direction}\n\n## Приклад\n\nВласна геометрична навчальна сцена, 4 с, 640×360, 24 fps, без звуку. Приклад показує принцип, а не результат AI-моделі або калібровану фізичну симуляцію. Написи та параметри редагуються; рух прив'язаний до часу таймлайна й seed. Різкість, світло й погода показані схематично. Для реального товару потрібні його дозволені матеріали.\n\nОперації монтажу залежать від можливостей редактора. Цей motion-блок не додає довільний ефект до чужого відео й не реалізує speed ramp для медіафайлу. Генерація shot — окрема платна дія зі свіжою оцінкою та погодженим бюджетом.\n\nЛіцензія оригінального коду/даних/кадрів: Apache-2.0. Вбудований шрифт Inter: OFL-1.1, ліцензія у public/fonts.\n`);
    const prompt = techniquePrompt(item.id);
    await save('prompt.md', `# ${item.nameUk}: промпт\n\nЗмінні: subject, action, setting, lighting, duration, family. Схема доступна через get_creative_item; build_technique_prompt перевіряє та підставляє значення.\n\n${prompt.prompt}\n\nЦе авторський приклад для вигаданої майстерні. Промпт не відправлявся моделі; preview.mp4 відтворено локальним renderer. Модельні поради й першоджерела: ../models.json. Не підміняйте контроль доступних параметрів припущеннями про назву моделі.\n`);
    await save('rubric.md', `# Перевірка ${item.nameUk}\n\n- Прийом відповідає визначенню: ${item.definitionUk}\n- Видно головну дію: ${item.direction}\n- Перевірити обмеження: ${item.avoidUk}\n- Кадр читабельний; заголовок і підпис не обрізані.\n- Повторний seek повертає той самий кадр; split не змінює фазу.\n- Власна схема явно відрізнена від результату генеративної моделі.\n- Реальний AI-кадр оцінюється окремо за сталістю предмета, простору та руху.\n\nПриклад без звуку; приймання вимови й музики не застосовується.\n`);
    await save('review.json', { status: 'candidate', reviewer: null, kind: 'original-schematic-study', frames: sampleFrames.map((frame, i) => ({ time: frame / 24, sha256: hashBytes(samples[i]) })), probe: report || null, visual: 'Pending inspection of actual frames. No human beta or paid model acceptance.', audio: 'Intentionally silent.' });
    await save('manifest.json', { formatVersion: 1, kind: 'technique', id: item.id, version: item.version, status: 'candidate', license: 'Apache-2.0', fontLicense: 'OFL-1.1', source: 'Original geometric teaching renderer; no external imagery, model output or purchased source.', rendererVersion: ENGINE_VERSION, rendererSha256, example: 'example.json', preview: values.posters ? null : 'preview.mp4', poster: 'poster.png', files: await Promise.all(files.sort().map(async file => { const bytes = await readFile(path.join(directory, file)); return { path: file, bytes: bytes.length, sha256: hashBytes(bytes) }; })) });
    process.stdout.write(JSON.stringify({ id: item.id, duration: report?.duration, frames: values.render ? 96 : 3, elapsedMs: Date.now() - started }) + '\n');
  }
} finally { await session.close(); }
