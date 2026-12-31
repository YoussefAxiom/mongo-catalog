const productSchema = {
  type: 'object',
  properties: {
    id: { type: 'string', example: '6770c1f2a4b3c4d5e6f7a8b9' },
    sku: { type: 'string', example: 'LAP-001' },
    name: { type: 'string', example: 'Aero 14 Laptop' },
    slug: { type: 'string', example: 'aero-14-laptop' },
    description: { type: 'string', nullable: true },
    priceCents: { type: 'integer', example: 129900 },
    price: { type: 'string', example: '1299.00' },
    currency: { type: 'string', example: 'USD' },
    stock: { type: 'integer', example: 12 },
    categoryId: { type: 'string', nullable: true },
    tags: { type: 'array', items: { type: 'string' } },
    status: { type: 'string', enum: ['active', 'archived'] },
    version: { type: 'integer', example: 1 },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
};

const productInput = {
  type: 'object',
  required: ['sku', 'name', 'priceCents', 'categoryId'],
  properties: {
    sku: { type: 'string', example: 'LAP-001' },
    name: { type: 'string', example: 'Aero 14 Laptop' },
    slug: { type: 'string', example: 'aero-14-laptop' },
    description: { type: 'string' },
    priceCents: { type: 'integer', minimum: 0, example: 129900 },
    currency: { type: 'string', default: 'USD' },
    stock: { type: 'integer', minimum: 0, default: 0 },
    categoryId: { type: 'string', example: '6770c1f2a4b3c4d5e6f7a8b9' },
    tags: { type: 'array', items: { type: 'string' } },
    status: { type: 'string', enum: ['active', 'archived'], default: 'active' },
  },
};

const productPatch = {
  type: 'object',
  required: ['version'],
  description: 'Partial update. `version` is the version you last read; a stale version returns 409.',
  properties: { ...productInput.properties, version: { type: 'integer', example: 1 } },
};

const categorySchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    name: { type: 'string' },
    slug: { type: 'string' },
    description: { type: 'string', nullable: true },
    parentId: { type: 'string', nullable: true },
    productCount: { type: 'integer' },
    createdAt: { type: 'string', format: 'date-time' },
    updatedAt: { type: 'string', format: 'date-time' },
  },
};

const categoryInput = {
  type: 'object',
  required: ['name'],
  properties: {
    name: { type: 'string', example: 'Laptops' },
    slug: { type: 'string', example: 'laptops' },
    description: { type: 'string' },
    parentId: { type: 'string', nullable: true },
  },
};

const errorSchema = {
  type: 'object',
  properties: {
    error: {
      type: 'object',
      properties: {
        code: { type: 'string', example: 'validation_error' },
        message: { type: 'string' },
        details: { type: 'array', items: { type: 'object' } },
        requestId: { type: 'string' },
      },
    },
  },
};

const idParam = { name: 'id', in: 'path', required: true, schema: { type: 'string' } };
const slugParam = { name: 'slug', in: 'path', required: true, schema: { type: 'string' } };
const writeErrors = {
  400: { $ref: '#/components/responses/BadRequest' },
  401: { $ref: '#/components/responses/Unauthorized' },
  409: { $ref: '#/components/responses/Conflict' },
};

export const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'mongo-catalog API',
    version: '1.0.0',
    description:
      'A product catalog API on MongoDB: products and categories, full-text search, price and category filters, pagination, optimistic concurrency and an archived state. Reads are public; writes need the `X-API-Key` header.',
  },
  servers: [{ url: '/', description: 'This deployment' }],
  tags: [{ name: 'Catalog' }, { name: 'Operations' }],
  components: {
    securitySchemes: { ApiKeyAuth: { type: 'apiKey', in: 'header', name: 'X-API-Key' } },
    schemas: {
      Product: productSchema,
      ProductInput: productInput,
      ProductPatch: productPatch,
      Category: categorySchema,
      CategoryInput: categoryInput,
      Error: errorSchema,
    },
    responses: {
      BadRequest: { description: 'Invalid input', content: { 'application/json': { schema: errorSchema } } },
      Unauthorized: { description: 'Missing or wrong API key', content: { 'application/json': { schema: errorSchema } } },
      NotFound: { description: 'Not found', content: { 'application/json': { schema: errorSchema } } },
      Conflict: { description: 'Duplicate, stale version or illegal state change', content: { 'application/json': { schema: errorSchema } } },
    },
  },
  paths: {
    '/health': {
      get: { tags: ['Operations'], summary: 'Liveness and database check', responses: { 200: { description: 'Healthy' }, 503: { description: 'Database unreachable' } } },
    },
    '/api/v1/stats': {
      get: { tags: ['Operations'], summary: 'Catalog totals, inventory value and per-category breakdown', responses: { 200: { description: 'Totals' } } },
    },
    '/api/v1/products': {
      get: {
        tags: ['Catalog'],
        summary: 'List and search products',
        parameters: [
          { name: 'q', in: 'query', schema: { type: 'string' }, description: 'Full-text search over name, description and tags' },
          { name: 'category', in: 'query', schema: { type: 'string' }, description: 'Category slug or id; child categories are included' },
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['active', 'archived', 'all'], default: 'active' } },
          { name: 'minPrice', in: 'query', schema: { type: 'integer' }, description: 'Minimum price in cents' },
          { name: 'maxPrice', in: 'query', schema: { type: 'integer' }, description: 'Maximum price in cents' },
          { name: 'tag', in: 'query', schema: { type: 'string' } },
          { name: 'inStock', in: 'query', schema: { type: 'string', enum: ['true', 'false'] } },
          { name: 'sort', in: 'query', schema: { type: 'string', enum: ['relevance', 'name', 'newest', 'price_asc', 'price_desc'], default: 'relevance' } },
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 20, maximum: 100 } },
        ],
        responses: {
          200: {
            description: 'A page of products',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    data: { type: 'array', items: productSchema },
                    meta: {
                      type: 'object',
                      properties: { total: { type: 'integer' }, page: { type: 'integer' }, limit: { type: 'integer' }, pages: { type: 'integer' } },
                    },
                  },
                },
              },
            },
          },
          400: { $ref: '#/components/responses/BadRequest' },
        },
      },
      post: {
        tags: ['Catalog'],
        summary: 'Create a product',
        security: [{ ApiKeyAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: productInput } } },
        responses: { 201: { description: 'Created', content: { 'application/json': { schema: productSchema } } }, ...writeErrors },
      },
    },
    '/api/v1/products/{id}': {
      get: { tags: ['Catalog'], summary: 'Read one product', parameters: [idParam], responses: { 200: { description: 'Product', content: { 'application/json': { schema: productSchema } } }, 404: { $ref: '#/components/responses/NotFound' } } },
      patch: {
        tags: ['Catalog'],
        summary: 'Update a product (send the version you last read)',
        security: [{ ApiKeyAuth: [] }],
        parameters: [idParam],
        requestBody: { required: true, content: { 'application/json': { schema: productPatch } } },
        responses: { 200: { description: 'Updated', content: { 'application/json': { schema: productSchema } } }, 404: { $ref: '#/components/responses/NotFound' }, ...writeErrors },
      },
    },
    '/api/v1/products/{id}/archive': {
      post: { tags: ['Catalog'], summary: 'Archive a product (soft delete)', security: [{ ApiKeyAuth: [] }], parameters: [idParam], responses: { 200: { description: 'Archived', content: { 'application/json': { schema: productSchema } } }, 404: { $ref: '#/components/responses/NotFound' }, ...writeErrors } },
    },
    '/api/v1/products/{id}/restore': {
      post: { tags: ['Catalog'], summary: 'Restore an archived product', security: [{ ApiKeyAuth: [] }], parameters: [idParam], responses: { 200: { description: 'Restored', content: { 'application/json': { schema: productSchema } } }, 404: { $ref: '#/components/responses/NotFound' }, ...writeErrors } },
    },
    '/api/v1/categories': {
      get: {
        tags: ['Catalog'],
        summary: 'List categories with product counts',
        parameters: [
          { name: 'parentId', in: 'query', schema: { type: 'string' }, description: 'A category id, or `root` for top-level categories' },
          { name: 'tree', in: 'query', schema: { type: 'string', enum: ['true', 'false'], default: 'false' }, description: 'Return a nested tree instead of a flat list' },
        ],
        responses: { 200: { description: 'Categories', content: { 'application/json': { schema: { type: 'object', properties: { data: { type: 'array', items: categorySchema } } } } } } },
      },
      post: {
        tags: ['Catalog'],
        summary: 'Create a category',
        security: [{ ApiKeyAuth: [] }],
        requestBody: { required: true, content: { 'application/json': { schema: categoryInput } } },
        responses: { 201: { description: 'Created', content: { 'application/json': { schema: categorySchema } } }, ...writeErrors },
      },
    },
    '/api/v1/categories/{slug}': {
      get: { tags: ['Catalog'], summary: 'Read one category by slug', parameters: [slugParam], responses: { 200: { description: 'Category', content: { 'application/json': { schema: categorySchema } } }, 404: { $ref: '#/components/responses/NotFound' } } },
    },
    '/api/v1/categories/{id}': {
      patch: {
        tags: ['Catalog'],
        summary: 'Update a category',
        security: [{ ApiKeyAuth: [] }],
        parameters: [idParam],
        requestBody: { required: true, content: { 'application/json': { schema: categoryInput } } },
        responses: { 200: { description: 'Updated', content: { 'application/json': { schema: categorySchema } } }, 404: { $ref: '#/components/responses/NotFound' }, ...writeErrors },
      },
      delete: { tags: ['Catalog'], summary: 'Delete an empty category', security: [{ ApiKeyAuth: [] }], parameters: [idParam], responses: { 204: { description: 'Deleted' }, 404: { $ref: '#/components/responses/NotFound' }, 409: { $ref: '#/components/responses/Conflict' } } },
    },
  },
};
