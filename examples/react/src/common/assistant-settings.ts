import { AssistantOverrides } from '@green-api/whatsapp-calls';

const KEY = 'assistantSettings';

/** The assistant panel's settings. Empty fields fall back to the instance settings. */
export function loadAssistantSettings(): AssistantOverrides {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') as AssistantOverrides;
  } catch {
    return {};
  }
}

export function saveAssistantSettings(settings: AssistantOverrides): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // private mode: the settings live until the page closes
  }
}
