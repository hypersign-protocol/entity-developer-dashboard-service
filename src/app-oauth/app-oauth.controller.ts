import {
  Body,
  Controller,
  ValidationPipe,
  Post,
  UsePipes,
  HttpCode,
  UseFilters,
  Headers,
  Logger,
  Get,
  Query,
  Req,
} from '@nestjs/common';

import {
  AppAuthService,
  GRANT_TYPES,
} from 'src/app-auth/services/app-auth.service';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiExcludeEndpoint,
  ApiHeader,
  ApiQuery,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { AllExceptionsFilter } from 'src/utils/utils';
import {
  AppSecretHeader,
  OauthTokenExpiryHeader,
} from './dtos/app-sercret.decorator';
import {
  GenerateTokenDto,
  GenerateTokenError,
  GenerateTokenResponse,
  PERMISSIONS_DESCRIPTION,
  AppError,
} from './dtos/generate-token.dto';

@UseFilters(AllExceptionsFilter)
@ApiTags('Application')
@Controller('/api/v1/app')
export class AppOauthController {
  constructor(private readonly appAuthService: AppAuthService) {}

  @ApiHeader({
    name: 'X-Api-Secret-Key',
    description: 'Provide Api Secret  key to get access token',
    required: true,
  })
  @ApiHeader({
    name: 'Origin',
    description: 'Origin as you set in application cors',
    required: false,
  })
  @ApiHeader({
    name: 'ExpiresIn',
    description:
      'Specifie when this token should expire (in hours). Only whole numbers (≥ 1) are allowed. Default is 4h.',
    required: false,
  })
  @ApiBadRequestResponse({
    status: 400,
    description: 'Error occured at the time of generating access token',
    type: AppError,
  })
  @Post('oauth')
  @HttpCode(200)
  @ApiResponse({
    status: 200,
    description: 'AccessToken generated',
    type: GenerateTokenResponse,
  })
  @ApiUnauthorizedResponse({
    description: 'Unauthorized',
    type: GenerateTokenError,
  })
  @ApiQuery({
    name: 'grant_type',
    description:
      'The type of grant used to request an access token. Optional when `permissions` is sent; if both are sent they must match.',
    required: false,
    // Quest is deprecated: still accepted, but no longer documented.
    enum: Object.values(GRANT_TYPES).filter(
      (grantType) => grantType !== GRANT_TYPES.access_service_quest,
    ),
  })
  @ApiQuery({ name: 'businessId', required: false, type: String })
  @ApiBody({
    type: GenerateTokenDto,
    required: false,
    description: PERMISSIONS_DESCRIPTION,
    examples: {
      default: { summary: 'Default permissions', value: {} },
      ssi: {
        summary: 'SSI permissions',
        value: { permissions: ['READ_DID', 'VERIFY_CREDENTIAL'] },
      },
      kyc: {
        summary: 'KYC permissions',
        value: { permissions: ['READ_SESSION', 'READ_VERIFIED_USER'] },
      },
      kyb: {
        summary: 'KYB permissions',
        value: { permissions: ['READ_COMPANY', 'READ_DOCUMENT'] },
      },
    },
  })
  @UsePipes(ValidationPipe)
  generateAccessToken(
    @Headers('X-Api-Secret-Key') apiSectretKey: string,
    @AppSecretHeader() appSecreatKey,
    @Headers('ExpiresIn') oauthexpiresin: string,
    @OauthTokenExpiryHeader() expiresin,
    @Query('grant_type') grantType,
    @Query('businessId') businessId?: string,
    // Validated in the service, so requests without it behave as before.
    @Body('permissions') permissions?: unknown,
  ): Promise<{ access_token; expiresIn; tokenType }> {
    Logger.log('generateAccessToken() method: starts', 'AppOAuthController');
    return this.appAuthService.generateAccessToken(
      appSecreatKey,
      expiresin,
      grantType,
      businessId,
      permissions,
    );
  }

  // grant type: [access_service], ?grant_type=access_service&serviceId=
  // serviceId
  @ApiQuery({
    name: 'grant_type',
    description: 'Grant type for this token',
    required: true,
  })
  @ApiQuery({
    name: 'serviceId',
    description: 'Service Id for the request token',
    required: true,
  })
  @ApiBadRequestResponse({
    status: 400,
    description: 'Error occured at the time of generating access token',
    type: AppError,
  })
  @ApiBearerAuth('Authorization')
  @ApiExcludeEndpoint()
  @Get('access-control/token')
  @HttpCode(200)
  @ApiResponse({
    status: 200,
    description: 'AccessToken generated',
    type: GenerateTokenResponse,
  })
  @ApiUnauthorizedResponse({
    description: 'Unauthorized',
    type: GenerateTokenError,
  })
  @UsePipes(ValidationPipe)
  generateAccessToken1(
    @Query('grant_type') grantType,
    @Query('serviceId') serviceId,
    @Req() request,
  ): Promise<{ access_token; expiresIn; tokenType }> {
    const { user } = request;
    const { session } = request;
    //
    Logger.log('reGenerateAppSecretKey() method: starts', 'AppOAuthController');

    return this.appAuthService.grantPermission(
      grantType,
      serviceId,
      user,
      session,
    );
  }
}
