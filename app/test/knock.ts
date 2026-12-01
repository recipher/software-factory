/**
 * The fake Knock client every test runs against. `app/test/knock-setup.ts`
 * mocks `~/lib/knock.server` with it for every test file, so no test can reach
 * real Knock, even with `KNOCK_API_KEY` set in the shell.
 */

export interface RecordedTrigger {
  workflow: string;
  recipients: unknown[];
  actor: unknown;
  data: unknown;
  idempotencyKey: string | undefined;
}

interface TriggerParams {
  recipients: unknown[];
  actor?: unknown;
  data?: unknown;
}

/** Every workflow triggered since the test began, oldest first. */
export const calls: RecordedTrigger[] = [];

let clientAvailable = true;
let triggerError: Error | null = null;

const fakeClient = {
  workflows: {
    trigger(
      workflow: string,
      params: TriggerParams,
      options?: { idempotencyKey?: string }
    ) {
      calls.push({
        workflow,
        recipients: params.recipients,
        actor: params.actor,
        data: params.data,
        idempotencyKey: options?.idempotencyKey,
      });
      if (triggerError) return Promise.reject(triggerError);
      return Promise.resolve({ workflow_run_id: `fake-run-${calls.length}` });
    },
  },
};

/** What `~/lib/knock.server` exports as `knock` while tests run. */
export function fakeKnockClient() {
  return clientAvailable ? fakeClient : null;
}

/** Makes every trigger from now on reject with `error`, as if Knock were down. */
export function failTriggersWith(error: Error) {
  triggerError = error;
}

/** Makes `knock` null from now on, as if `KNOCK_API_KEY` were unset. */
export function removeKnockClient() {
  clientAvailable = false;
}

export function resetKnockFake() {
  calls.length = 0;
  clientAvailable = true;
  triggerError = null;
}

/**
 * Waits for Notifications fired without being awaited. One `setImmediate` tick
 * is enough, because better-sqlite3 is synchronous: a notifier reaches its
 * trigger before it awaits anything.
 */
export function flushNotifications() {
  return new Promise<void>((resolve) => setImmediate(resolve));
}
