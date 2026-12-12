import { describe, it, expect } from 'vitest';

import { epcisFields, sendEventsAsBody } from '../nodes/TracePass/EpcisDescription';
import { PARSED_JSON } from '../nodes/TracePass/JsonInput';
import { TracePass } from '../nodes/TracePass/TracePass.node';

/**
 * Capture sends the Events (JSON) input as the whole request body. n8n hands
 * a JSON parameter over as a string; nesting it under a key (the old
 * `send.property: 'epcisBody'`) gave the API `{ "epcisBody": "<text>" }`, in
 * which it found no events for any input shape.
 */

const event = {
	type: 'ObjectEvent',
	eventTime: '2026-05-09T11:58:00.000Z',
	eventTimeZoneOffset: '+02:00',
	epcList: ['https://id.tracepass.eu/01/09506000134352/21/1'],
	action: 'OBSERVE',
};
const document = {
	'@context': 'https://ref.gs1.org/standards/epcis/2.0.0/epcis-context.jsonld',
	type: 'EPCISDocument',
	schemaVersion: '2.0',
	creationDate: '2026-05-09T12:00:00.000Z',
	epcisBody: { eventList: [event] },
};

const ctx = (value) => ({
	getNodeParameter: () => value,
	getNode: () => ({ name: 'TracePass', type: 'tracePass', typeVersion: 1, parameters: {} }),
});
const send = (value) =>
	sendEventsAsBody.call(ctx(value), { url: '/api/v1/epcis/capture', body: {} });

describe('EPCIS Capture request body', () => {
	for (const [shape, input] of [
		['an EPCISDocument', document],
		['a single event', event],
		['an array of events', [event]],
	]) {
		it(`sends ${shape} as the body itself, from text or an object`, async () => {
			expect((await send(JSON.stringify(input))).body).toEqual(input);
			expect((await send(input)).body).toEqual(input);
		});
	}

	it('refuses input that is not JSON', async () => {
		await expect(send('{ not json')).rejects.toThrow('not valid JSON');
	});

	it('does not nest the input under a body key', () => {
		const events = epcisFields.find((p) => p.name === 'events');
		expect(events.routing.send.property).toBeUndefined();
		expect(events.routing.send.preSend).toEqual([sendEventsAsBody]);
	});
});

describe('every JSON parameter is sent parsed', () => {
	// n8n passes a `json` parameter to routing as text; sent unparsed, the API
	// gets a string where it expects an array or object (400), and a `send`
	// without `property` sends nothing at all.
	const jsonParameters = [];
	const walk = (props) => {
		for (const p of props ?? []) {
			if (p.type === 'json') jsonParameters.push(p);
			walk(p.options);
			walk(p.values);
		}
	};
	walk(new TracePass().description.properties);

	it('finds the JSON parameters', () => {
		expect(jsonParameters.length).toBeGreaterThan(5);
	});

	for (const p of jsonParameters) {
		it(`${p.name} is parsed before it is sent`, () => {
			const send = p.routing?.send;
			if (!send) return; // read by another parameter's routing, not sent by itself
			const parsedUnderKey =
				send.property !== undefined &&
				typeof send.value === 'string' &&
				send.value.includes('JSON.parse($value');
			const bodyFromPreSend = send.property === undefined && (send.preSend?.length ?? 0) > 0;
			expect(parsedUnderKey || bodyFromPreSend).toBe(true);
		});
	}

	it('PARSED_JSON parses text and passes an object through', () => {
		expect(PARSED_JSON).toContain('JSON.parse($value)');
	});
});
