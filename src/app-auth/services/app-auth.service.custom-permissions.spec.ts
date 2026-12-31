import {
  CAVACH_KYB_ACCESS_MATRIX,
  CAVACH_KYC_ACCESS_MATRIX,
  QUEST_ACCESS_MATRIX,
  SSI_ACCESS_MATRIX,
  TokenModule,
} from 'src/config/access-matrix';
import { SERVICE_TYPES } from 'src/supported-service/services/iServiceList';
import { generateHash } from 'src/utils/utils';
import { AppAuthService } from './app-auth.service';

const store = new Map<string, string>();
const ttls = new Map<string, number>();
const sets = new Map<string, Set<string>>();
jest.mock('src/utils/redis.provider', () => ({
  redisClient: {
    get: jest.fn(async (k) => store.get(k) ?? null),
    set: jest.fn(async (k, v, mode, ttl) => {
      store.set(k, v);
      if (mode === 'EX') ttls.set(k, ttl);
    }),
    ttl: jest.fn(async (k) => ttls.get(k) ?? -2),
    expire: jest.fn(async (k, ttl) => ttls.set(k, ttl)),
    sadd: jest.fn(async (k, v) =>
      sets.set(k, (sets.get(k) ?? new Set()).add(v)),
    ),
    smembers: jest.fn(async (k) => [...(sets.get(k) ?? [])]),
    del: jest.fn(async (...keys) =>
      keys.forEach((k) => {
        store.delete(k);
        sets.delete(k);
      }),
    ),
  },
}));
jest.mock('../../edv/services/edv.clientFactory', () => ({
  EdvClientManagerFactoryService: class {},
}));

describe('AppAuthService generateAccessToken with permissions', () => {
  let service: AppAuthService;
  let secretMatches: boolean;

  const setup = (serviceType: SERVICE_TYPES) => {
    const app = {
      appId: 'app-1',
      userId: 'owner-1',
      subdomain: 'acme',
      whitelistedCors: ['*'],
      services: [{ id: serviceType }],
    };
    service = new AppAuthService(
      ...([] as unknown as ConstructorParameters<typeof AppAuthService>),
    );
    Object.assign(service, {
      config: { get: () => 'secret' },
      jwt: { signAsync: async (data) => data },
      appRepository: { findOne: async () => app },
      userRepository: { findOne: async () => ({ userId: 'owner-1' }) },
      appAuthSecretService: { comapareSecret: async () => secretMatches },
    });
  };
  // The mocked JWT is its own payload.
  const request = async (permissions?: unknown, grantType?, hours = 4) => {
    const { access_token } = await service.generateAccessToken(
      'prefix.secret',
      hours,
      grantType,
      undefined,
      permissions,
    );
    return {
      token: access_token,
      session: JSON.parse(store.get(access_token.sessionId)),
    };
  };
  const errorOf = async (promise: Promise<unknown>) => {
    const error: any = await promise.then(
      () => undefined,
      (e) => e,
    );
    expect(error?.getStatus()).toBe(400);
    return error.getResponse().message[0];
  };

  beforeEach(() => {
    [store, ttls, sets].forEach((m) => m.clear());
    secretMatches = true;
    setup(SERVICE_TYPES.SSI_API);
  });

  it('keeps the default flow when permissions are not sent', async () => {
    const { token, session } = await request();
    expect(token.sessionId).toBe(generateHash('app-1_customer'));
    expect(session.accessList).toEqual(SSI_ACCESS_MATRIX[TokenModule.APP_AUTH]);
    expect(sets.size).toBe(0);
  });

  it('grants only the requested permissions, apart from the default session', async () => {
    const before = await request();
    const custom = await request(['VERIFY_CREDENTIAL', 'VERIFY_CREDENTIAL']);
    const after = await request();

    expect(custom.session.accessList).toEqual(['VERIFY_CREDENTIAL']);
    expect(custom.token.grantType).toBe('access_service_ssi');
    expect(custom.token.sessionId).not.toBe(before.token.sessionId);
    expect(after).toEqual(before);
  });

  it('shares a session between orderings, not between sets', async () => {
    const a = await request(['READ_DID', 'WRITE_DID']);
    const b = await request(['WRITE_DID', 'READ_DID']);
    const c = await request(['READ_DID']);
    expect(a.token.sessionId).toBe(b.token.sessionId);
    expect(a.token.sessionId).not.toBe(c.token.sessionId);
  });

  it('keeps the session as long as its longest token', async () => {
    const { token } = await request(['READ_DID'], undefined, 400);
    await request(['READ_DID'], undefined, 1);
    expect(ttls.get(token.sessionId)).toBe(400 * 3600);
    expect(ttls.get('app:custom-sessions:app-1')).toBe(400 * 3600);
  });

  it.each([[[]], [null], ['READ_DID'], [{}], [[1]]])(
    'rejects malformed permissions %j',
    async (permissions) => {
      expect(await errorOf(request(permissions))).toContain('non-empty array');
    },
  );

  it.each([
    [SERVICE_TYPES.SSI_API, ['ALL', 'WRITE_CREDIT', 'WRITE_SESSION']],
    [
      SERVICE_TYPES.CAVACH_API,
      [
        'ALL',
        'WRITE_CREDIT',
        'WRITE_SESSION_DECISION',
        'WRITE_AUTH',
        'UPDATE_COMPANY_STATUS',
        'VERIFY_DOCUMENT',
        'WRITE_COMPLIANCE',
        'READ_DID',
      ],
    ],
    [SERVICE_TYPES.QUEST, ['ALL', 'READ_DID']],
  ])('rejects blocked and foreign permissions for %s', async (type, list) => {
    setup(type);
    for (const permission of list) {
      expect(await errorOf(request([permission]))).toContain(permission);
    }
    expect(store.size).toBe(0);
  });

  it('never allowlists ALL', () => {
    [
      SSI_ACCESS_MATRIX,
      CAVACH_KYC_ACCESS_MATRIX,
      CAVACH_KYB_ACCESS_MATRIX,
      QUEST_ACCESS_MATRIX,
    ].forEach((matrix) =>
      expect(matrix[TokenModule.CUSTOMER_REQUESTABLE]).not.toContain('ALL'),
    );
  });

  it('gives consent permissions to customers who request them', async () => {
    const consent = [
      'READ_CONSENT_NOTICE',
      'WRITE_CONSENT_NOTICE',
      'READ_CONSENT_REQUEST',
      'WRITE_CONSENT_REQUEST',
      'READ_CONSENT_RECORD',
    ];
    setup(SERVICE_TYPES.CAVACH_API);
    const { token, session } = await request(consent);
    expect(token.grantType).toBe('access_service_kyc');
    expect(session.accessList).toEqual(consent);

    // What the consent APIs need from the linked SSI service
    const ssi = [
      'WRITE_DID',
      'WRITE_CREDENTIAL',
      'VERIFY_CREDENTIAL',
      'WRITE_PRESENTATION',
      'VERIFY_PRESENTATION',
      'CHECK_LIVE_STATUS',
    ];
    setup(SERVICE_TYPES.SSI_API);
    expect((await request(ssi)).session.accessList).toEqual(ssi);
  });

  it('keeps consent permissions out of tokens that can reach a browser', () => {
    const consentIn = (module: TokenModule) =>
      [CAVACH_KYC_ACCESS_MATRIX, CAVACH_KYB_ACCESS_MATRIX].flatMap((matrix) =>
        (matrix[module] as string[]).filter((p) => /_CONSENT_/.test(p)),
      );
    expect(consentIn(TokenModule.VERIFIER)).toEqual([]);
    expect(consentIn(TokenModule.APP_AUTH)).toEqual([]);
    expect(consentIn(TokenModule.DASHBOARD)).not.toContain(
      'WRITE_CONSENT_REQUEST',
    );
  });

  it('infers KYC or KYB when grant_type is omitted', async () => {
    setup(SERVICE_TYPES.CAVACH_API);
    const grantOf = async (p, g?) => (await request(p, g)).token.grantType;
    expect(await grantOf(['WRITE_DOC_OCR'])).toBe('access_service_kyc');
    expect(await grantOf(['WRITE_COMPANY'])).toBe('access_service_kyb');
    expect(await grantOf(['READ_CREDIT'])).toBe('access_service_kyc');
    expect(await grantOf(['READ_CREDIT'], 'access_service_kyb')).toBe(
      'access_service_kyb',
    );
  });

  it('rejects KYC/KYB mixes and mismatched grant types', async () => {
    setup(SERVICE_TYPES.CAVACH_API);
    expect(
      await errorOf(request(['WRITE_DOC_OCR', 'WRITE_COMPANY'])),
    ).toContain('cannot be combined');
    expect(
      await errorOf(request(['WRITE_COMPANY'], 'access_service_kyc')),
    ).toContain('WRITE_COMPANY');
    expect(
      await errorOf(request(['READ_CREDIT'], 'access_service_ssi')),
    ).toContain('Invalid grant_type');
  });

  it('checks the secret before the permissions', async () => {
    secretMatches = false;
    await expect(request(['ALL'])).rejects.toMatchObject({ status: 401 });
  });

  it('propagates app updates to custom sessions', async () => {
    const { token } = await request(['READ_DID']);
    await (service as any).updateAppRedis('app-1', 'owner-1', {
      whitelistedCors: ['https://acme.com'],
    });
    expect(JSON.parse(store.get(token.sessionId))).toMatchObject({
      whitelistedCors: ['https://acme.com'],
      accessList: ['READ_DID'],
    });
  });
});
