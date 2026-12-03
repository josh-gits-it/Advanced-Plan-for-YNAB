// Isolated-world pub/sub bus for extension bridge messages.
// Replaces window CustomEvent('YNAB_EXT_MESSAGE') so main-world page scripts
// cannot spoof or intercept internal content-script notifications.
// IMPORTANT: Never import this module from page_script.ts (main world).

import { createLogger } from './logger';

const log = createLogger('bridgeBus');

export type BridgeMessageDetail = {
	type: string;
	payload?: unknown;
	[key: string]: unknown;
};

type BridgeMessageHandler = (detail: BridgeMessageDetail) => void;

const listeners = new Set<BridgeMessageHandler>();

export function emitBridgeMessage(detail: BridgeMessageDetail): void {
	for (const handler of Array.from(listeners)) {
		try {
			handler(detail);
		} catch (err) {
			log.error('bridge_bus.subscriber_error', err, { type: detail.type });
		}
	}
}

export function subscribeBridgeMessage(handler: BridgeMessageHandler): () => void {
	listeners.add(handler);
	return () => {
		listeners.delete(handler);
	};
}
