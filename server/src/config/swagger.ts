import swaggerJsdoc from 'swagger-jsdoc';

const options: swaggerJsdoc.Options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'TentKart Marketplace API',
      version: '1.0.0',
      description:
        'Multi-vendor tent house and event equipment rental marketplace API. Monetary fields use integer paise; calendar dates use YYYY-MM-DD in vendor business timezone (default Asia/Kolkata).',
    },
    servers: [
      {
        url: '/api/v1',
        description: 'API v1 Base Path',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
      schemas: {
        ErrorResponse: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: false },
            error: {
              type: 'object',
              properties: {
                code: { type: 'string', example: 'VALIDATION_ERROR' },
                message: { type: 'string', example: 'Request validation failed' },
                details: { type: 'array', items: { type: 'object' } },
                requestId: { type: 'string', example: 'req_7c1f94b2' },
              },
            },
          },
        },
      },
    },
  },
  apis: [
    './src/modules/**/*.routes.ts',
    './src/modules/**/*.ts',
    './dist/modules/**/*.routes.js',
    './dist/modules/**/*.js',
  ],
};

export const swaggerSpec = swaggerJsdoc(options);
