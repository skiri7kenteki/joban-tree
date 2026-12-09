// 会話の始めに、GitHub の main と手元がすれ違っていないかを確かめる（SessionStart フック）。
// PC の Claude Code と、claude.ai のプロジェクトのスレッドの両方が main を進めるため、
// 古い CLAUDE.md・PROGRESS.md のまま作業を始めないようにする。
// - main にいて、手元に直しかけ・push していない commit が無く、GitHub が先に進んでいれば、main を最新にする（早送りだけ。何も消えない）
// - それ以外のすれ違い（push していない commit・直しかけがあるのに遅れている）は、Claude Code と持ち主に知らせるだけ
// - ネットにつながらないときは何もしない（会話は止めない）
import { execSync } from 'node:child_process';

/** git を動かして、出力を返す。失敗したら null */
function git(args, timeout = 20000) {
  try {
    return execSync(`git ${args}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout }).trim();
  } catch {
    return null;
  }
}

/** 結果を Claude Code（additionalContext）と持ち主（systemMessage）に返して終わる */
function finish(message) {
  if (message) {
    const out = {
      systemMessage: message,
      hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: message },
    };
    process.stdout.write(JSON.stringify(out));
  }
  process.exit(0);
}

/** 数を数える（失敗したら 0） */
function count(range) {
  return Number(git(`rev-list --count ${range}`) ?? 0) || 0;
}

if (git('fetch --quiet origin main', 30000) === null) {
  finish('GitHub の main が最新か確かめられませんでした（ネットにつながらない？）。作業の前に git pull --rebase してください。');
}

const branch = git('rev-parse --abbrev-ref HEAD') ?? '';
const dirty = (git('status --porcelain --untracked-files=no') ?? '') !== '';
const behind = count('HEAD..origin/main'); // GitHub の main にあって手元に無い commit
const ahead = count('origin/main..HEAD'); // 手元にあって GitHub の main に無い commit

if (branch === 'main') {
  if (behind > 0 && ahead === 0 && !dirty) {
    // 早送りだけ（手元の変更は無いので何も消えない）
    if (git('merge --ff-only --quiet origin/main') !== null) {
      finish(`GitHub の main が ${behind} 件進んでいたので、手元の main を最新にしました（プロジェクトのスレッドの作業を取り込みました）。CLAUDE.md・PROGRESS.md は最新を読んでください。`);
    }
    finish(`GitHub の main が ${behind} 件進んでいます。最新にできなかったので、作業の前に git pull --rebase してください。`);
  }
  if (behind > 0) {
    const local = [ahead > 0 ? `push していない commit（${ahead} 件）` : '', dirty ? '直しかけのファイル' : '']
      .filter(Boolean)
      .join('と');
    finish(
      `GitHub の main が ${behind} 件進んでいます（プロジェクトのスレッドの作業）。手元に${local}があるので、自動では最新にしていません。` +
        '持ち主に伝え、commit してから git pull --rebase してください（PROGRESS.md がぶつかったら両方の記録を残す）。',
    );
  }
  if (ahead > 0) {
    finish(`手元の main に push していない commit が ${ahead} 件あります。プロジェクトのスレッドからは見えないので、区切りがついたら push してください（記録だけの commit は公開を動かしません）。`);
  }
  finish(null);
}

// main 以外の枝（プロジェクトのスレッドの claude/… など）：知らせるだけ
if (behind > 0) {
  finish(`今の枝（${branch}）は GitHub の main より ${behind} 件遅れています。CLAUDE.md・PROGRESS.md の最新は origin/main にあります。`);
}
finish(null);
