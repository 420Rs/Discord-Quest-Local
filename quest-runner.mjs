import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const API = 'https://discord.com/api';
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) discord/1.0.9215 Chrome/138.0.7204.251 Electron/37.6.0 Safari/537.36';
const SUPER_PROPERTIES = Buffer.from(JSON.stringify({
  os: 'Windows',
  browser: 'Discord Client',
  release_channel: 'stable',
  client_version: '1.0.9215',
  os_version: '10.0.19045',
  os_arch: 'x64',
  app_arch: 'x64',
  system_locale: 'en-US',
  browser_user_agent: USER_AGENT,
  browser_version: '37.6.0',
  client_build_number: 471091,
  native_build_number: 72186,
  client_event_source: null
})).toString('base64');
const VIDEO_TASKS = new Set(['WATCH_VIDEO', 'WATCH_VIDEO_ON_MOBILE']);
const SUPPORTED_TASKS = ['WATCH_VIDEO', 'WATCH_VIDEO_ON_MOBILE', 'PLAY_ON_DESKTOP'];
const sleep = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(new Error('Stopped by user'));
  const timer = setTimeout(done, ms);
  function done() {
    signal?.removeEventListener('abort', stop);
    resolve();
  }
  function stop() {
    clearTimeout(timer);
    reject(new Error('Stopped by user'));
  }
  signal?.addEventListener('abort', stop, { once: true });
});

export function normalizeToken(value = '') {
  return value.trim().replace(/^TOKEN\s*=\s*/i, '').replace(/^(['"])(.*)\1$/, '$2').trim();
}

function tasksOf(quest) {
  return quest?.config?.task_config_v2?.tasks ?? quest?.config?.task_config?.tasks ?? {};
}

export function taskOf(quest) {
  const tasks = tasksOf(quest);
  return SUPPORTED_TASKS.find(type => tasks[type]) ?? Object.keys(tasks)[0] ?? null;
}

export function targetOf(quest, task) {
  return Number(tasksOf(quest)?.[task]?.target ?? 0);
}

export function progressOf(quest, task) {
  const progress = quest?.user_status?.progress?.[task];
  return Number(typeof progress === 'number' ? progress : progress?.value ?? 0);
}

export function rewardOf(quest) {
  const reward = quest?.config?.rewards_config?.rewards?.[0];
  return reward?.orb_quantity ? `${reward.orb_quantity} Orbs` : reward?.messages?.name ?? 'Unknown';
}

export function nameOf(quest) {
  return quest?.config?.messages?.quest_name?.trim() || quest?.id || 'Unknown';
}

export function isExpired(quest) {
  return Date.now() > new Date(quest?.config?.expires_at ?? 0).getTime();
}

export function makeApi(token, log = console.log) {
  return async function request(path, { method = 'GET', body, version = 'v10' } = {}) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 30_000);
      let response;
      try {
        response = await fetch(`${API}/${version}${path}`, {
          method,
          headers: {
            Authorization: token,
            'Content-Type': 'application/json',
            'User-Agent': USER_AGENT,
            Accept: '*/*',
            'Accept-Language': 'en-US,en;q=0.9',
            Origin: 'https://discord.com',
            Referer: 'https://discord.com/channels/@me',
            'X-Discord-Locale': 'en-US',
            'X-Discord-Timezone': 'Asia/Bangkok',
            'X-Super-Properties': SUPER_PROPERTIES,
            'X-Debug-Options': 'bugReporterEnabled',
            'Sec-CH-UA': '"Not)A;Brand";v="8", "Chromium";v="138"',
            'Sec-CH-UA-Mobile': '?0',
            'Sec-CH-UA-Platform': '"Windows"',
            'Sec-Fetch-Dest': 'empty',
            'Sec-Fetch-Mode': 'cors',
            'Sec-Fetch-Site': 'same-origin'
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: controller.signal
        });
      } finally {
        clearTimeout(timeout);
      }

      const text = await response.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = text; }

      if (response.status === 429 && attempt < 5) {
        const delay = Math.ceil(Number(data?.retry_after ?? 1) * 1000) + 100;
        log(`Rate limited; doi ${Math.ceil(delay / 1000)}s...`);
        await sleep(delay);
        continue;
      }

      if (!response.ok) {
        throw new Error(`Discord API ${method} ${path} -> ${response.status}: ${data?.message ?? response.statusText}`);
      }
      return data;
    }
  };
}

async function enroll(api, quest) {
  if (quest?.user_status?.enrolled_at) return;
  quest.user_status = await api(`/quests/${quest.id}/enroll`, {
    method: 'POST',
    body: { location: 11, is_targeted: false, metadata_raw: null }
  });
}

async function runVideo(api, quest, task, log, signal) {
  const target = targetOf(quest, task);
  let progress = progressOf(quest, task);
  const enrolledAt = new Date(quest.user_status.enrolled_at).getTime();

  while (!quest.user_status?.completed_at && progress < target) {
    const allowed = Math.min(target, Math.floor((Date.now() - enrolledAt) / 1000) + 10);
    if (allowed <= progress) {
      await sleep(1000, signal);
      continue;
    }

    const next = Math.min(target, allowed, progress + 7);
    const status = await api(`/quests/${quest.id}/video-progress`, {
      method: 'POST',
      body: { timestamp: next }
    });
    quest.user_status = status;
    progress = Math.max(next, progressOf(quest, task));
    log(`Progress ${progress}/${target}s`);
    if (!status?.completed_at) await sleep(1000, signal);
  }
}

async function runDesktop(api, quest, task, log, signal) {
  const taskConfig = tasksOf(quest)[task];
  const applicationId = taskConfig?.applications?.[0]?.id ?? quest?.config?.application?.id;
  if (!applicationId) throw new Error('Quest khong co application_id');

  const remaining = Math.max(0, targetOf(quest, task) - progressOf(quest, task));
  const maxHeartbeats = Math.ceil(remaining / 60) + 3;

  for (let i = 0; i < maxHeartbeats && !quest.user_status?.completed_at; i++) {
    if (signal?.aborted) throw new Error('Stopped by user');
    quest.user_status = await api(`/quests/${quest.id}/heartbeat`, {
      method: 'POST',
      body: { application_id: applicationId, terminal: false }
    });
    log(`Heartbeat ${i + 1}/${maxHeartbeats}`);
    if (!quest.user_status?.completed_at) await sleep(60_000, signal);
  }

  if (!quest.user_status?.completed_at) throw new Error('Quest khong hoan thanh truoc timeout');
  quest.user_status = await api(`/quests/${quest.id}/heartbeat`, {
    method: 'POST',
    body: { application_id: applicationId, terminal: true }
  });
}

export async function execute(api, quest, log = console.log, signal) {
  const task = taskOf(quest);
  log(`${nameOf(quest)} [${task ?? 'UNKNOWN'}]`);

  if (quest?.user_status?.completed_at) {
    log('Completed. Claim reward manually in Discord.');
    return;
  }
  if (!SUPPORTED_TASKS.includes(task)) {
    log('Skip: task chua duoc ho tro');
    return;
  }

  if (!quest?.user_status?.enrolled_at) log('Enrolling...');
  await enroll(api, quest);
  if (VIDEO_TASKS.has(task)) await runVideo(api, quest, task, log, signal);
  else await runDesktop(api, quest, task, log, signal);
  log('Completed. Claim reward manually in Discord.');
}

export function questView(quest, state) {
  const task = taskOf(quest);
  return {
    id: quest.id,
    name: nameOf(quest),
    task,
    supported: SUPPORTED_TASKS.includes(task),
    progress: task ? progressOf(quest, task) : 0,
    target: task ? targetOf(quest, task) : 0,
    reward: rewardOf(quest),
    state: state ?? (quest?.user_status?.claimed_at ? 'claimed' : quest?.user_status?.completed_at ? 'completed' : 'ready')
  };
}

async function selfTest() {
  const quest = {
    id: '1',
    config: {
      expires_at: '2999-01-01T00:00:00Z',
      messages: { quest_name: 'Test Quest' },
      task_config_v2: { tasks: { WATCH_VIDEO: { target: 30 } } },
      rewards_config: { rewards: [{ orb_quantity: 50 }] }
    },
    user_status: { progress: { WATCH_VIDEO: { value: 7 } } }
  };
  assert.equal(taskOf(quest), 'WATCH_VIDEO');
  assert.equal(targetOf(quest, 'WATCH_VIDEO'), 30);
  assert.equal(progressOf(quest, 'WATCH_VIDEO'), 7);
  assert.equal(rewardOf(quest), '50 Orbs');
  assert.equal(isExpired(quest), false);
  assert.equal(normalizeToken(' TOKEN="abc.def" '), 'abc.def');

  const completedQuest = structuredClone(quest);
  completedQuest.user_status.completed_at = '2026-01-01T00:00:00Z';
  let apiCalled = false;
  const completedLogs = [];
  await execute(async () => { apiCalled = true; }, completedQuest, message => completedLogs.push(message));
  assert.equal(apiCalled, false);
  assert.match(completedLogs.at(-1), /manually in Discord/);

  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    assert.equal(url, `${API}/v10/quests/test/enroll`);
    assert.equal(init.method, 'POST');
    assert.equal(init.headers.Authorization, 'test-token');
    assert.equal(init.headers.Origin, 'https://discord.com');
    assert.ok(init.headers['X-Super-Properties']);
    return new Response(JSON.stringify({ enrolled_at: '2026-01-01T00:00:00Z' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  };
  try {
    const result = await makeApi('test-token')('/quests/test/enroll', { method: 'POST', body: {} });
    assert.equal(result.enrolled_at, '2026-01-01T00:00:00Z');
  } finally {
    globalThis.fetch = realFetch;
  }
  console.log('Self-test OK');
}

async function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has('--self-test')) return selfTest();

  const token = normalizeToken(process.env.DISCORD_TOKEN);
  if (!token) throw new Error('Thieu DISCORD_TOKEN. Hay chay bang .\\run.ps1');

  const api = makeApi(token);
  const user = await api('/users/@me');
  console.log(`Account: ${user.global_name || user.username} (${user.id})`);

  const response = await api('/quests/@me');
  const quests = (response?.quests ?? []).filter(quest => !isExpired(quest) && !quest?.user_status?.claimed_at);

  if (!quests.length) {
    console.log('Khong co quest dang cho xu ly.');
    return;
  }

  console.log(`Tim thay ${quests.length} quest:`);
  for (const quest of quests) {
    const task = taskOf(quest);
    const progress = task ? `${progressOf(quest, task)}/${targetOf(quest, task)}` : '-';
    console.log(`- ${nameOf(quest)} | ${task ?? 'UNKNOWN'} | ${progress} | ${rewardOf(quest)}`);
  }

  if (!args.has('--run')) {
    console.log('\nList-only. Chay .\\run.ps1 -Run de thuc thi.');
    return;
  }

  let failures = 0;
  for (const quest of quests) {
    try { await execute(api, quest); }
    catch (error) {
      failures++;
      console.error(`  Failed: ${error.message}`);
    }
  }
  if (failures) {
    console.error(`\n${failures}/${quests.length} quest that bai.`);
    process.exitCode = 1;
  }
}

function reportFatal(error) {
  if (/Discord API .* -> 401:/.test(error.message)) {
    console.error('Error: Discord tu choi token (401 Unauthorized).');
    console.error('Chi dan gia tri token; khong dan TOKEN=, dau nhay, email hay mat khau. Token cu co the da het han.');
  } else {
    console.error(`Error: ${error.message}`);
  }
  process.exitCode = 1;
}

const isDirect = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirect) main().catch(reportFatal);
