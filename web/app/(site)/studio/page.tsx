import UploadForm from '@/components/UploadForm';
import { getI18n } from '@/lib/i18n/server';
import { currentUser } from '@/lib/auth';
import { getCreator } from '@/lib/store';

function SignInFirst({ t, next }: { t: (k: string) => string; next: string }) {
  return <div className="panel" style={{ maxWidth: 560 }}><p>{t('auth.needed')}</p><div><a className="btn primary" href={`/signin?next=${encodeURIComponent(next)}`}>{t('auth.signin')}</a></div></div>;
}

export default async function StudioPage() {
  const { t } = await getI18n();
  const user = await currentUser();
  const creatorName = user?.creatorId ? getCreator(user.creatorId)?.name ?? null : null;
  return (
    <>
      <div className="stack" style={{ gap: 6 }}>
        <h1>{t('studio.title')}</h1>
        <p className="lede">{t('studio.lede')}</p>
      </div>
      <div className="two">
        {user ? <UploadForm creatorName={creatorName} defaultName={user.name} /> : <SignInFirst t={t} next="/studio" />}
        <div className="panel studio-help">
          <h3>{t('studio.lrc.title')}</h3>
          <p className="note">{t('studio.lrc.help')}</p>
          <pre className="code">{`[00:04.00]Amazing grace, how sweet the sound
[00:08.50]<00:08.50>That <00:09.00>saved <00:09.80>a <00:10.20>wretch<00:12.00>`}</pre>
          <p className="note">{t('studio.lrc.time')}</p>
          <h3>{t('studio.ruby.title')}</h3>
          <pre className="code">{`{聖|きよ}し この{夜|よる}
{平安|píng'ān}{夜|yè}`}</pre>
          <p className="note">{t('studio.ruby.help')}</p>
          <h3>{t('studio.after.title')}</h3>
          <ol className="note" style={{ margin: 0, paddingLeft: '1.2em', display: 'grid', gap: 4 }}>
            <li>{t('studio.after.1')}</li>
            <li>{t('studio.after.2')}</li>
            <li>{t('studio.after.3')}</li>
            <li>{t('studio.after.4')}</li>
          </ol>
        </div>
      </div>
    </>
  );
}
