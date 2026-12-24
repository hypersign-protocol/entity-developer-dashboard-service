import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import * as request from 'supertest';
import { AppAuthService } from 'src/app-auth/services/app-auth.service';
import { AppOauthController } from './app-oauth.controller';

describe('AppOauthController', () => {
  let controller: AppOauthController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AppOauthController],
      providers: [],
    })
      // Auto-mock constructor dependencies these smoke tests don't exercise.
      .useMocker(() => ({}))
      .compile();

    controller = module.get<AppOauthController>(AppOauthController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});

describe('POST /api/v1/app/oauth', () => {
  const generateAccessToken = jest.fn().mockResolvedValue({});
  let app: INestApplication;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [AppOauthController],
      providers: [
        { provide: AppAuthService, useValue: { generateAccessToken } },
      ],
    }).compile();
    app = module.createNestApplication();
    await app.init();
  });
  beforeEach(() => generateAccessToken.mockClear());
  afterAll(() => app.close());

  const post = () =>
    request(app.getHttpServer())
      .post('/api/v1/app/oauth?grant_type=access_service_ssi')
      .set('X-Api-Secret-Key', 'prefix.secret');
  const expectPermissions = (permissions) =>
    expect(generateAccessToken).toHaveBeenCalledWith(
      'prefix.secret',
      4,
      'access_service_ssi',
      undefined,
      permissions,
    );

  it('documents the requestable permissions, never ALL', () => {
    const doc: any = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    const { description, required } =
      doc.paths['/api/v1/app/oauth'].post.requestBody;
    const { items } = doc.components.schemas.GenerateTokenDto.properties
      .permissions as any;

    expect(required).toBe(false);
    ['VERIFY_CREDENTIAL', 'WRITE_DOC_OCR', 'WRITE_COMPANY'].forEach((p) => {
      expect(description).toContain(`\`${p}\``);
      expect(items.enum).toContain(p);
    });
    expect(items.enum).not.toContain('ALL');
    expect(description).not.toContain('`ALL`');
  });

  it('does not document the deprecated Quest service', () => {
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    const docs = JSON.stringify(doc);

    expect(docs).toContain('access_service_kyb');
    expect(docs).not.toMatch(/quest\b(?<!request)|VERIFY_USER/i);
  });

  it('passes no permissions without a body', async () => {
    await post().expect(200);
    expectPermissions(undefined);
  });

  it.each([[{}], [{ other: 1 }], [[1]]])(
    'ignores the unrelated body %j',
    async (body) => {
      await post().send(body).expect(200);
      expectPermissions(undefined);
    },
  );

  it('passes the requested permissions', async () => {
    await post()
      .send({ permissions: ['READ_DID'] })
      .expect(200);
    expectPermissions(['READ_DID']);
  });
});
