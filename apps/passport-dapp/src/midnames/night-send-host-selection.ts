import type { NetworkConfig } from '@input-output-hk/mn-passport-account/ports';
import { validNightCredentialBytes } from './night-send-credential.js';
import type { BrowserNightSendScope } from './night-send-journal.js';
import type { ConnectedNightSendOptions } from './night-send-host.js';

export function selectedOwnerGuard(
  options: ConnectedNightSendOptions,
  scope: BrowserNightSendScope,
  network: NetworkConfig,
) {
  return () => {
    options.checkScope();
    const account = options.account;
    if (!validNightCredentialBytes(account.credentialId))
      throw new Error('The selected NIGHT owner changed. Reopen the original payment.');
    const credentialId = Array.from(account.credentialId, (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('');
    if (
      account.address !== scope.source ||
      account.networkId !== network.networkId ||
      account.bindingId !== network.bindingId ||
      account.scheme !== 'jubjub-schnorr' ||
      credentialId !== scope.credentialId
    )
      throw new Error('The selected NIGHT owner changed. Reopen the original payment.');
  };
}
