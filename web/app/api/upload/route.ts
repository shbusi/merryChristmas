import { parseLrc } from '@/lib/lyrics';
import { ensureCreator, newId, upsertSong, type Rights } from '@/lib/store';
import { processSongInBackground, saveUpload } from '@/lib/songs';
import { fail, json } from '@/lib/http';

const MAX_BYTES = 50 * 1024 * 1024;
const AUDIO_EXT = /\.(mp3|wav|m4a|aac|ogg|opus|flac)$/i;

export async function POST(req: Request) {
  let form: FormData;
  try { form = await req.formData() } catch { return fail('업로드 형식이 올바르지 않습니다.') }

  const title = String(form.get('title') ?? '').trim().slice(0, 120);
  const creatorName = String(form.get('creatorName') ?? '').trim().slice(0, 80);
  const rights = String(form.get('rights') ?? '');
  const source = String(form.get('source') ?? '').trim().slice(0, 200);
  const lrc = String(form.get('lrc') ?? '');
  const mr = form.get('mr');
  const guide = form.get('guide');

  if (!title || !creatorName) return fail('곡 제목과 크리에이터 이름을 입력하세요.');
  if (rights === 'licensed') return fail('기존 CCM 곡은 퍼블리셔 라이선스 계약 후에 열립니다.');
  if (rights !== 'pd' && rights !== 'original') return fail('저작권 유형을 선택하세요.');
  if (form.get('attest') !== 'on') return fail('업로드 권리 확인에 동의해야 게시할 수 있습니다.');
  if (!(mr instanceof File) || mr.size === 0) return fail('MR 오디오 파일을 첨부하세요.');
  for (const f of [mr, guide]) {
    if (!(f instanceof File) || f.size === 0) continue;
    if (f.size > MAX_BYTES) return fail('오디오 파일은 50MB 이하만 올릴 수 있습니다.');
    if (!AUDIO_EXT.test(f.name)) return fail('mp3, wav, m4a, aac, ogg, opus, flac 파일만 올릴 수 있습니다.');
  }
  const lyrics = parseLrc(lrc);
  if (!lyrics.length) return fail('가사를 LRC 형식으로 입력하세요. 예: [00:05.00]주 은혜 놀라워');

  const id = newId('s');
  const creator = await ensureCreator(creatorName);
  const mrPath = saveUpload(id, mr.name, Buffer.from(await mr.arrayBuffer()));
  const guidePath = guide instanceof File && guide.size > 0 ? saveUpload(id, 'guide-' + guide.name, Buffer.from(await guide.arrayBuffer())) : undefined;

  await upsertSong({
    id, title, creatorId: creator.id, creatorName, rights: rights as Rights, source,
    status: 'processing', keys: [], hasGuide: false, durationSec: 0, lyrics,
    createdAt: new Date().toISOString(),
  });
  processSongInBackground(id, mrPath, guidePath);
  return json({ id }, 202);
}
