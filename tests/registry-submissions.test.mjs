import { runInNewContext } from 'node:vm';
import { describe, it, expect } from 'vitest';

import { TracePass } from '../nodes/TracePass/TracePass.node';

/**
 * What the three registration steps send. The platform refuses an unknown or empty value,
 * so an optional input left empty must not reach the body at all.
 */

const { properties } = new TracePass().description;

/**
 * The body and query n8n would build from the inputs shown for an operation.
 * @param {string} operation the operation's value
 * @param {Record<string, unknown>} input what the user filled in; the rest keeps its default
 * @returns {{ body: Record<string, unknown>, query: Record<string, unknown> }} what is sent
 */
function sent(operation, input = {}) {
	const filled = {};
	const out = { body: {}, query: {} };
	for (const p of properties) {
		const show = p.displayOptions?.show;
		if (!show?.operation?.includes(operation) || !show.resource?.includes('passport')) continue;
		const visible = Object.entries(show).every(
			([key, values]) => key === 'resource' || key === 'operation' || values.includes(filled[key]),
		);
		if (!visible) continue;
		const $value = Object.hasOwn(input, p.name) ? input[p.name] : p.default;
		filled[p.name] = $value;
		const send = p.routing?.send;
		if (!send) continue;
		const expression = /^=\{\{(.*)\}\}$/s.exec(send.value ?? '')?.[1];
		const value = expression ? runInNewContext(expression, { $value }) : $value;
		if (value !== undefined) out[send.type][send.property] = value;
	}
	// Arrays made inside the sandbox have another prototype; compare plain JSON.
	return JSON.parse(JSON.stringify(out));
}

const UPI = 'https://id.tracepass.eu/01/04012345678901/21/SN-0001';

describe('EU DPP Registry submissions', () => {
	it('lists and prepares for the test Registry unless told otherwise', () => {
		expect(sent('getRegistrySubmissions')).toEqual({
			body: {},
			query: { environment: 'acceptance' },
		});
		expect(sent('prepareRegistrySubmissions')).toEqual({
			body: { environment: 'acceptance' },
			query: {},
		});
		expect(
			sent('prepareRegistrySubmissions', {
				registryPrepareEnvironment: 'production',
				registryKeyExpiresOn: '2027-06-30T00:00:00.000Z',
			}).body,
		).toEqual({ environment: 'production', keyExpiresOn: '2027-06-30' });
	});

	it('reports the task number, then the registered passports', () => {
		expect(sent('reportRegistrySubmission', { registryTaskId: 'task-1' }).body).toEqual({
			state: 'submitted',
			taskId: 'task-1',
		});
		const passports = [{ upi: UPI, registrationId: 'URI-ABCD-EFGH-JKLM' }];
		for (const input of [passports, JSON.stringify(passports)]) {
			expect(
				sent('reportRegistrySubmission', {
					registrySubmissionState: 'registered',
					registryReportedPassports: input,
				}).body,
			).toEqual({ state: 'registered', passports });
		}
	});

	it('reports a failure, with or without the refused passports', () => {
		const failed = { registrySubmissionState: 'failed' };
		expect(sent('reportRegistrySubmission', failed).body).toEqual({ state: 'failed' });
		const passports = [{ upi: UPI, errorCodes: ['NOT_RESOLVABLE_UPI'] }];
		expect(
			sent('reportRegistrySubmission', {
				...failed,
				registryRefusedPassports: JSON.stringify(passports),
				registrySubmissionErrorCodes: 'TECHNICAL_ERROR, ,OTHER',
			}).body,
		).toEqual({ state: 'failed', passports, errorCodes: ['TECHNICAL_ERROR', 'OTHER'] });
	});
});
