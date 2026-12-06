import { getApiBase } from './config';

async function json(res) {
  let data = null;
  try { data = await res.json(); } catch { /* ignore */ }
  if (!res.ok) {
    const err = new Error(data?.error || `Error ${res.status}`);
    err.status = data?.status || res.status;
    throw err;
  }
  return data;
}

export const getLighttableConfig = () => fetch(`${getApiBase()}/lighttable/config`).then(json);
export const getLighttableTargets = () => fetch(`${getApiBase()}/lighttable/targets`).then(json);
export const getLighttableSent = (ids) => fetch(`${getApiBase()}/lighttable/sent?ids=${ids.join(',')}`).then(json);

export const sendLinksToLighttable = (linkIds, target, newSlide) =>
  fetch(`${getApiBase()}/lighttable/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ link_ids: linkIds, target, new_slide: newSlide }),
  }).then(json);

export const sendExportToLighttable = (exportFile, target, newSlide) =>
  fetch(`${getApiBase()}/lighttable/send-export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...exportFile, target, new_slide: newSlide }),
  }).then(json);

export async function saveLighttableSetting(key, value) {
  return fetch(`${getApiBase()}/settings`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key, value }),
  }).then(json);
}
