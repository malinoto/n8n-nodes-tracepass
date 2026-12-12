import type {
	IDataObject,
	IExecuteSingleFunctions,
	IHttpRequestOptions,
	PreSendAction,
} from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

/**
 * n8n hands a `json` parameter to the routing layer as the text the user typed.
 * Sent as is, the API receives a string where it expects an array or object,
 * so every JSON parameter is parsed before it is sent.
 */

/** `send.value` for a JSON parameter sent under a body key: the parsed value. */
export const PARSED_JSON = '={{ typeof $value === "string" ? JSON.parse($value) : $value }}';

/**
 * A `preSend` that makes a JSON parameter the whole request body. (`send` with
 * no `property` sends nothing at all, so a body-is-the-input operation needs this.)
 * @param parameterName the node parameter holding the JSON
 * @returns the preSend action
 */
export function jsonParameterAsBody(parameterName: string): PreSendAction {
	return function (
		this: IExecuteSingleFunctions,
		requestOptions: IHttpRequestOptions,
	): Promise<IHttpRequestOptions> {
		const raw: unknown = this.getNodeParameter(parameterName);
		let body: unknown = raw;
		if (typeof raw === 'string') {
			try {
				body = JSON.parse(raw);
			} catch {
				return Promise.reject(
					new NodeOperationError(this.getNode(), `${parameterName} is not valid JSON`),
				);
			}
		}
		requestOptions.body = body as IDataObject | IDataObject[];
		return Promise.resolve(requestOptions);
	};
}
