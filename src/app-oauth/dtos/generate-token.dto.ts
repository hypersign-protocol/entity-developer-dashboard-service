import { IsNotEmpty, IsString, IsNumber } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import {
  CAVACH_KYB_ACCESS_MATRIX,
  CAVACH_KYC_ACCESS_MATRIX,
  SSI_ACCESS_MATRIX,
  TokenModule,
} from 'src/config/access-matrix';

// Built from the allowlists the API enforces, so the docs can't drift from it.
// Quest is deprecated and left out on purpose.
const REQUESTABLE_PERMISSIONS: Record<string, string[]> = {
  SSI: SSI_ACCESS_MATRIX[TokenModule.CUSTOMER_REQUESTABLE],
  KYC: CAVACH_KYC_ACCESS_MATRIX[TokenModule.CUSTOMER_REQUESTABLE],
  KYB: CAVACH_KYB_ACCESS_MATRIX[TokenModule.CUSTOMER_REQUESTABLE],
};

export const PERMISSIONS_DESCRIPTION = [
  'Exact permissions for the token, replacing the defaults. Omit to get the default permissions.',
  'Permissions must belong to the service your API secret was created for. KYC and KYB permissions cannot be combined in one token.',
  ...Object.entries(REQUESTABLE_PERMISSIONS).map(
    ([service, permissions]) =>
      `**${service}:** ${permissions.map((p) => `\`${p}\``).join(', ')}`,
  ),
].join('\n\n');

export class GenerateTokenDto {
  @ApiProperty({
    description: PERMISSIONS_DESCRIPTION,
    example: ['READ_DID', 'VERIFY_CREDENTIAL'],
    enum: [...new Set(Object.values(REQUESTABLE_PERMISSIONS).flat())],
    isArray: true,
    required: false,
  })
  permissions?: string[];
}

export class GenerateTokenError {
  @ApiProperty({
    description: 'statusCode',
    example: 401,
  })
  @IsNumber()
  statusCode: number;

  @ApiProperty({
    description: 'message',
    example: ['access_denied'],
  })
  @IsString()
  message: string;

  @ApiProperty({
    description: 'Unauthorized',
    example: 'Unauthorized',
  })
  @IsString()
  error: 'Unauthorized';
}
export class GenerateTokenResponse {
  @ApiProperty({
    description: 'accessToken',
    example:
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJhcHBJZCI6IjRkNjhmMjNmLTcwZjQtNDFhZC1hMGViLTU3MjA4YTZlOTcxMSIsImFwcFNlY3JldCI6IjNjN2NiNTY1LTZmNWQtNGY2MC1hMjQ2LTZhOGFjYWVhMmY0MyIsImdyYW50VHlwZSI6ImNsaWVudF9jcmVkZW50aWFscyIsImlhdCI6MTY3NDAyMDY3NCwiZXhwIjoxNjc0MDM1MDc0fQ.P-AbheTJMxQNGLTkGWOsnct4M0nKCd-7oUFGqMCpIDM',
  })
  @IsNotEmpty()
  @IsString()
  access_token: string;

  @ApiProperty({
    description: 'Type of token',
    example: 'Bearer',
  })
  @IsNotEmpty()
  @IsString()
  tokenType: string;

  @ApiProperty({
    description: 'Token expiry time',
    example: 14400,
  })
  @IsNotEmpty()
  @IsNumber()
  expiresIn: number;
}

export class RegenrateAppApiSecretResponse {
  @ApiProperty({
    description: 'apiSecretKey for getting access token',
    example: 'xyz.ert34nbhjf48959',
  })
  apiSecretKey: string;
}

export class AppError {
  @ApiProperty({
    description: 'statusCode',
    example: 400,
  })
  @IsNumber()
  statusCode: number;

  @ApiProperty({
    description: 'message',
    example: ['error message 1', 'error message 2'],
  })
  @IsString()
  message: Array<string>;

  @ApiProperty({
    description: 'error',
    example: 'Bad Request',
  })
  @IsString()
  error: string;
}
