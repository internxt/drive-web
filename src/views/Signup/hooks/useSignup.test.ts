import { renderHook } from '@testing-library/react';
import { SdkFactory } from 'app/core/factory/sdk';
import * as bip39 from 'bip39';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useSignUp } from './useSignup';

vi.mock('utils', () => ({
  generateCaptchaToken: vi.fn(),
}));

vi.mock('@internxt/lib', () => ({
  aes: {
    encrypt: vi.fn().mockReturnValue('mock-encrypted'),
    decrypt: vi.fn().mockReturnValue('mock-decrypted'),
  },
}));

vi.mock('bip39', async () => {
  const actual = await vi.importActual<typeof import('bip39')>('bip39');
  return {
    ...actual,
    generateMnemonic: vi.fn().mockReturnValue('mock-mnemonic'),
  };
});

vi.mock('services/auth.service', () => ({
  readReferalCookie: vi.fn().mockReturnValue('mock-referral'),
}));

vi.mock('app/core/factory/sdk', () => ({
  SdkFactory: {
    getNewApiInstance: vi.fn().mockReturnValue({
      createAuthClient: vi.fn().mockReturnValue({
        register: vi.fn().mockResolvedValue({
          token: 'mock-token',
          user: {
            userId: 'mock-user-id',
            mnemonic: 'mock-decrypted-mnemonic',
            appSumoDetails: 'mock-appSumoDetails',
            avatar: 'mock-avatar',
            keys: {
              ecc: {
                privateKey: 'mock-private-key',
                publicKey: 'mock-public-key',
              },
              kyber: {
                publicKey: '',
                privateKey: '',
              },
            },
          },
        }),
        registerPreCreatedUser: vi.fn().mockResolvedValue({
          token: 'mock-token',
          user: {
            userId: 'mock-user-id',
            mnemonic: 'mock-encrypted-mnemonic',
            keys: {
              ecc: {
                privateKey: 'mock-private-key',
                publicKey: 'mock-public-key',
              },
              kyber: {
                publicKey: '',
                privateKey: '',
              },
            },
          },
        }),
      }),
    }),
  },
}));

vi.mock('app/crypto/services/keys.service', () => ({
  getKeys: vi.fn().mockResolvedValue({
    ecc: {
      privateKey: 'mock-private-key',
      publicKeyEncrypted: 'mock-public-key',
    },
    kyber: {
      publicKey: 'mock-private-kyber-key',
      privateKeyEncrypted: 'mock-public-kyber-key',
    },
  }),
}));

vi.mock('app/crypto/services/utils', () => ({
  decryptTextWithKey: vi.fn().mockReturnValue('mock-decrypted-mnemonic'),
  encryptTextWithKey: vi.fn().mockReturnValue('mock-encrypted-mnemonic'),
  encryptText: vi.fn().mockReturnValue('mock-encrypted-text'),
  passToHash: vi.fn().mockReturnValue({ hash: 'mock-hash', salt: 'mock-salt' }),
}));

describe('useSignUp', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('When the custom hook is called, then returns the correct functions', () => {
    const { result } = renderHook(() => useSignUp('activate'));
    expect(result.current).toHaveProperty('doRegister');
    expect(result.current).toHaveProperty('doRegisterPreCreatedUser');
  });

  it('when called with valid data, then it encrypts data, generates keys, and returns the expected user and token', async () => {
    const { result } = renderHook(() => useSignUp('activate'));
    const { doRegister } = result.current;

    const response = await doRegister('test@example.com', 'mockPassword', 'mockCaptcha');

    expect(response).toEqual({
      xUser: {
        userId: 'mock-user-id',
        mnemonic: 'mock-decrypted-mnemonic',
        appSumoDetails: 'mock-appSumoDetails',
        avatar: 'mock-avatar',
        keys: {
          ecc: {
            privateKey: 'mock-private-key',
            publicKey: 'mock-public-key',
          },
          kyber: {
            publicKey: '',
            privateKey: '',
          },
        },
      },
      xToken: 'mock-token',
      xNewToken: undefined,
      mnemonic: 'mock-decrypted-mnemonic',
    });

    expect(bip39.generateMnemonic).toHaveBeenCalledWith(256);
    expect(SdkFactory.getNewApiInstance).toHaveBeenCalled();
  });

  it('when called with valid data and invitation ID, then it creates a pre-registered user and returns the expected data', async () => {
    const { result } = renderHook(() => useSignUp('activate'));
    const { doRegisterPreCreatedUser } = result.current;

    const response = await doRegisterPreCreatedUser(
      'test@example.com',
      'mockPassword',
      'mockInvitationId',
      'mockCaptcha',
    );

    expect(response).toEqual({
      xUser: {
        userId: 'mock-user-id',
        mnemonic: 'mock-decrypted-mnemonic',
        keys: {
          ecc: {
            privateKey: 'mock-private-key',
            publicKey: 'mock-public-key',
          },
          kyber: {
            publicKey: '',
            privateKey: '',
          },
        },
        rootFolderId: undefined,
      },
      xToken: 'mock-token',
      xNewToken: undefined,
      mnemonic: 'mock-decrypted-mnemonic',
    });

    expect(bip39.generateMnemonic).toHaveBeenCalledWith(256);
    expect(SdkFactory.getNewApiInstance).toHaveBeenCalled();
  });

  it('When the invitation link has an email token, then it is sent to register the pre-created user', async () => {
    const { result } = renderHook(() => useSignUp('activate'));
    const { doRegisterPreCreatedUser } = result.current;
    const { registerPreCreatedUser } = SdkFactory.getNewApiInstance().createAuthClient();

    await doRegisterPreCreatedUser(
      'test@example.com',
      'mockPassword',
      'mockInvitationId',
      'mockCaptcha',
      'invitation-email-token',
    );

    expect(registerPreCreatedUser).toHaveBeenCalledWith(
      expect.objectContaining({
        invitationId: 'mockInvitationId',
        token: 'invitation-email-token',
      }),
    );
  });
});
