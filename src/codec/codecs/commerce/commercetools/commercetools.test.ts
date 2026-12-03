import { Request, MockFixture, massMock } from '../../../../common/test/rest-mock'
import axios from 'axios'
import { CommerceCodec } from '../../core'
import CommercetoolsCodecType, { CommercetoolsCodec } from '.'
import { ctoolsCategories, ctoolsCustomerGroups, ctoolsProduct, ctoolsSearchResult } from './test/responses'
import { exampleCustomerGroups, exampleCategoryTree, exampleCategoryTreeEs, exampleProduct } from './test/results'
import { categoriesRequest, customerGroupsRequest, oauthRequest, searchRequest } from './test/requests'
import { config } from './test/config'
import { flattenConfig } from '../../../../common/util'
import { PaginationArgs } from '../../../../common/types'

jest.mock('axios')

const identifiedProduct = (
	id: string,
	key: string | undefined,
	variantId: number,
	variantKey: string | undefined,
	sku: string | undefined
) => ({
	...ctoolsProduct(id),
	key,
	masterVariant: {
		...ctoolsProduct(id).masterVariant,
		id: variantId,
		key: variantKey,
		sku
	}
})

const identifiedExampleProduct = (
	id: string,
	key: string | undefined,
	variantId: number,
	variantKey: string | undefined,
	sku: string | undefined
) => ({
	...exampleProduct(id),
	...(key !== undefined ? { key } : {}),
	variants: [
		{
			...exampleProduct(id).variants[0],
			...(variantKey !== undefined ? { key: variantKey } : {}),
			id: `${variantId}`,
			sku: sku ?? ''
		}
	]
})

const configuredProduct = {
	...identifiedProduct('configured-id', 'configured-key', 1, 'master-key', 'master-sku'),
	variants: [{
		...identifiedProduct('configured-id', 'configured-key', 2, 'variant-key', 'variant-sku').masterVariant
	}]
}

const commerceRequests: MockFixture = {
	get: {
		'https://api.europe-west1.gcp.commercetools.com/test/categories?offset=0&limit=500': {
			data: ctoolsCategories
		},
		'https://api.europe-west1.gcp.commercetools.com/test/customer-groups?offset=0&limit=20': {
			data: ctoolsCustomerGroups
		},
		'https://api.europe-west1.gcp.commercetools.com/test/product-projections/search?filter=id%3A%22ExampleID%22&offset=0&limit=20': {
			data: ctoolsSearchResult(1, 20, 0, ['ExampleID'])
		},
		'https://api.europe-west1.gcp.commercetools.com/test/product-projections/search?filter=id%3A%22ExampleID%22%2C%22ExampleID2%22&offset=0&limit=20': {
			data: ctoolsSearchResult(2, 20, 0, ['ExampleID', 'ExampleID2'])
		},
		'https://api.europe-west1.gcp.commercetools.com/test/product-projections/search?filter=id%3A%22ExampleID%22%2C%22NotHere%22%2C%22ExampleID2%22&offset=0&limit=20': {
			data: ctoolsSearchResult(2, 20, 0, ['ExampleID', 'ExampleID2'])
		},
		'https://api.europe-west1.gcp.commercetools.com/test/product-projections/search?filter=id%3A%22MissingID%22&offset=0&limit=20': {
			data: ctoolsSearchResult(0, 20, 0, [])
		},
		'https://api.europe-west1.gcp.commercetools.com/test/product-projections/search?filter=id%3A%22configured-id%22&offset=0&limit=20': {
			data: {
				...ctoolsSearchResult(1, 20, 0, []),
				results: [configuredProduct]
			}
		},
		'https://api.europe-west1.gcp.commercetools.com/test/product-projections/search?filter=key%3A%22product-b%22%2C%22product-a%22&offset=0&limit=20': {
			data: {
				...ctoolsSearchResult(2, 20, 0, []),
				results: [
					identifiedProduct('product-a-id', 'product-a', 1, 'variant-a', 'sku-a'),
					identifiedProduct('product-b-id', 'product-b', 2, 'variant-b', 'sku-b')
				]
			}
		},
		'https://api.europe-west1.gcp.commercetools.com/test/product-projections/search?filter=variants.key%3A%22variant-b%22%2C%22variant-a%22&offset=0&limit=20': {
			data: {
				...ctoolsSearchResult(2, 20, 0, []),
				results: [
					identifiedProduct('product-a-id', 'product-a', 1, 'variant-a', 'sku-a'),
					identifiedProduct('product-b-id', 'product-b', 2, 'variant-b', 'sku-b')
				]
			}
		},
		'https://api.europe-west1.gcp.commercetools.com/test/product-projections/search?filter=variants.sku%3A%22sku-a%22%2C%22missing-sku%22&offset=0&limit=20': {
			data: {
				...ctoolsSearchResult(1, 20, 0, []),
				results: [identifiedProduct('product-a-id', undefined, 1, undefined, 'sku-a')]
			}
		},
		'https://api.europe-west1.gcp.commercetools.com/test/product-projections/search?filter=variants.id%3A2%2C1&offset=0&limit=20': {
			data: {
				...ctoolsSearchResult(2, 20, 0, []),
				results: [
					identifiedProduct('product-a-id', 'product-a', 1, 'variant-a', 'sku-a'),
					identifiedProduct('product-b-id', 'product-b', 2, 'variant-b', 'sku-b')
				]
			}
		},
		'https://api.europe-west1.gcp.commercetools.com/test/product-projections/search?filter=key%3A%2211111111-1111-4111-8111-111111111111%22&offset=0&limit=20': {
			data: ctoolsSearchResult(0, 20, 0, [])
		},
		'https://api.europe-west1.gcp.commercetools.com/test/product-projections/search?filter=id%3A%2211111111-1111-4111-8111-111111111111%22&offset=0&limit=20': {
			data: {
				...ctoolsSearchResult(1, 20, 0, []),
				results: [
					identifiedProduct(
						'11111111-1111-4111-8111-111111111111',
						'legacy-product',
						1,
						'legacy-variant',
						'legacy-sku'
					)
				]
			}
		},
		'https://api.europe-west1.gcp.commercetools.com/test/product-projections/search?text.en=%22Hit%22&offset=0&limit=20': {
			data: ctoolsSearchResult(30, 20, 0)
		},
		'https://api.europe-west1.gcp.commercetools.com/test/product-projections/search?text.en=%22Hit%22&offset=20&limit=20': {
			data: ctoolsSearchResult(30, 20, 1)
		},
		'https://api.europe-west1.gcp.commercetools.com/test/product-projections/search?text.en=%22Many%22&offset=9980&limit=20': {
			data: {
				...ctoolsSearchResult(20, 20, 0),
				total: 15000,
				offset: 9980,
				results: Array.from({length: 20}).map((_, index) => ctoolsProduct(`Many${9980 + index}`))
			}
		},
		'https://api.europe-west1.gcp.commercetools.com/test/product-projections/search?filter=categories.id%3A+subtree%28%22men-id%22%29&offset=0&limit=20': {
			data: ctoolsSearchResult(30, 20, 0)
		},
		'https://api.europe-west1.gcp.commercetools.com/test/product-projections/search?filter=categories.id%3A+subtree%28%22men-id%22%29&offset=20&limit=20': {
			data: ctoolsSearchResult(30, 20, 1)
		}
	},
	post: {
		'https://auth.europe-west1.gcp.commercetools.com/oauth/token?grant_type=client_credentials': {
			data: {
				access_token: 'token',
				token_type: 'Bearer',
				expires_in: 172775,
				scope: 'view_discount_codes:test view_categories:test view_cart_discounts:test view_customers:test view_product_selections:test view_published_products:test view_customer_groups:test view_products:test'
			}
		}
	}
}

describe('commercetools integration', function() {
	let codec: CommerceCodec
	let requests: Request[]

	beforeEach(async () => {
		jest.resetAllMocks()

		requests = []

		massMock(axios, requests, commerceRequests)

		codec = new CommercetoolsCodec(flattenConfig(config))
		await codec.init(new CommercetoolsCodecType())
	})

	test('getProduct', async () => {
		const result = await codec.getProduct({
			id: 'ExampleID'
		})

		expect(requests).toEqual([
			oauthRequest,
			searchRequest('filter=id%3A%22ExampleID%22&offset=0&limit=20')
		])

		expect(result).toEqual(exampleProduct('ExampleID'))
	})

	test('getProducts (multiple)', async () => {
		const result = await codec.getProducts({
			productIds: 'ExampleID,ExampleID2'
		})

		expect(requests).toEqual([
			oauthRequest,
			searchRequest('filter=id%3A%22ExampleID%22%2C%22ExampleID2%22&offset=0&limit=20')
		])

		expect(result).toEqual([
			exampleProduct('ExampleID'),
			exampleProduct('ExampleID2')
		])
	})

	test('getProducts (keyword)', async () => {
		const result = await codec.getProducts({
			keyword: 'Hit'
		})

		expect(requests).toEqual([
			oauthRequest,
			searchRequest('text.en=%22Hit%22&offset=0&limit=20'),
			searchRequest('text.en=%22Hit%22&offset=20&limit=20')
		])

		expect(result).toEqual(Array.from({length: 30}).map((_, index) => exampleProduct('Hit' + index)))
	})

	test('getProducts (category)', async () => {
		const products = await codec.getProducts({ category: {
			children: [],
			products: [],
			id: 'men-id',
			name: 'Men',
			slug: 'men',
			showInMenu: true,
		}})

		expect(requests).toEqual([
			oauthRequest,
			searchRequest('filter=categories.id%3A+subtree%28%22men-id%22%29&offset=0&limit=20'),
			searchRequest('filter=categories.id%3A+subtree%28%22men-id%22%29&offset=20&limit=20')
		])

		expect(products.length).toEqual(30)

		expect(products).toEqual(Array.from({length: 30}).map((_, index) => exampleProduct('Hit' + index)))
	})

	test('getProducts paginated (keyword)', async () => {
		const args = {
			keyword: 'Hit',

			pageNum: 1,
			pageSize: 20,
			pageCount: 1
		} as PaginationArgs

		const result = await codec.getProducts(args)

		expect(requests).toEqual([
			oauthRequest,
			searchRequest('text.en=%22Hit%22&offset=20&limit=20')
		])

		expect(args.total).toEqual(30)
		expect(result).toEqual(Array.from({length: 10}).map((_, index) => exampleProduct('Hit' + (index + 20))))
	})

	test('getProducts stops at the Commercetools entity limit', async () => {
		const args = {
			keyword: 'Many',
			pageNum: 499
		}

		const result = await codec.getProducts(args)

		expect(requests).toEqual([
			oauthRequest,
			searchRequest('text.en=%22Many%22&offset=9980&limit=20')
		])
		expect(args).toMatchObject({
			pageNum: 499,
			pageSize: 20,
			total: 10000
		})
		expect(result).toHaveLength(20)
	})

	test('getProducts beyond the Commercetools entity limit does not request', async () => {
		const args = {
			keyword: 'Many',
			pageNum: 500
		}

		await expect(codec.getProducts(args)).resolves.toEqual([])
		expect(requests).toEqual([])
		expect(args).toMatchObject({
			pageNum: 500,
			pageSize: 20,
			total: 10000
		})
	})

	test('getProducts paginated (category)', async () => {
		const args = {
			category: {
				children: [],
				products: [],
				id: 'men-id',
				name: 'Men',
				slug: 'men',
			},

			pageNum: 1,
			pageSize: 20,
			pageCount: 1
		} as PaginationArgs

		const products = await codec.getProducts(args)

		expect(requests).toEqual([
			oauthRequest,
			searchRequest('filter=categories.id%3A+subtree%28%22men-id%22%29&offset=20&limit=20')
		])

		expect(products.length).toEqual(10)

		expect(args.total).toEqual(30)
		expect(products).toEqual(Array.from({length: 10}).map((_, index) => exampleProduct('Hit' + (index + 20))))
	})

	test('getProduct (missing)', async () => {
		await expect(codec.getProduct({
			id: 'MissingID'
		})).resolves.toBeNull()

		expect(requests).toEqual([
			oauthRequest,
			searchRequest('filter=id%3A%22MissingID%22&offset=0&limit=20')
		])
	})

	test('getProducts (multiple, one missing)', async () => {
		const result = await codec.getProducts({
			productIds: 'ExampleID,NotHere,ExampleID2'
		})

		expect(requests).toEqual([
			oauthRequest,
			searchRequest('filter=id%3A%22ExampleID%22%2C%22NotHere%22%2C%22ExampleID2%22&offset=0&limit=20')
		])

		expect(result).toEqual([
			exampleProduct('ExampleID'),
			null,
			exampleProduct('ExampleID2')
		])
	})

	test('getProducts by identifiers', async () => {
		const scenarios = [
			{
				identifier: { value: 'product', product: 'key' },
				productIds: 'product-b,product-a',
				query: 'filter=key%3A%22product-b%22%2C%22product-a%22&offset=0&limit=20',
				expected: [
					identifiedExampleProduct('product-b-id', 'product-b', 2, 'variant-b', 'sku-b'),
					identifiedExampleProduct('product-a-id', 'product-a', 1, 'variant-a', 'sku-a')
				]
			},
			{
				identifier: { value: 'variant', variant: 'key' },
				productIds: 'variant-b,variant-a',
				query: 'filter=variants.key%3A%22variant-b%22%2C%22variant-a%22&offset=0&limit=20',
				expected: [
					identifiedExampleProduct('product-b-id', 'product-b', 2, 'variant-b', 'sku-b'),
					identifiedExampleProduct('product-a-id', 'product-a', 1, 'variant-a', 'sku-a')
				]
			},
			{
				identifier: { value: 'variant' },
				productIds: 'sku-a,missing-sku',
				query: 'filter=variants.sku%3A%22sku-a%22%2C%22missing-sku%22&offset=0&limit=20',
				expected: [identifiedExampleProduct('product-a-id', undefined, 1, undefined, 'sku-a'), null]
			},
			{
				identifier: { value: 'variant', variant: 'id' },
				productIds: '2,1',
				query: 'filter=variants.id%3A2%2C1&offset=0&limit=20',
				expected: [
					identifiedExampleProduct('product-b-id', 'product-b', 2, 'variant-b', 'sku-b'),
					identifiedExampleProduct('product-a-id', 'product-a', 1, 'variant-a', 'sku-a')
				]
			}
		] as const

		for (const [index, scenario] of scenarios.entries()) {
			const requestStart = requests.length
			const result = await codec.getProducts({
				productIds: scenario.productIds,
				identifier: scenario.identifier
			})

			const expectedRequests = index === 0 ?
				[oauthRequest, searchRequest(scenario.query)] :
				[searchRequest(scenario.query)]

			expect(requests.slice(requestStart)).toEqual(expectedRequests)
			expect(result).toEqual(scenario.expected)
		}
	})

	test('getProducts with default product ID keeps legacy variant selection', async () => {
		const result = await codec.getProducts({
			productIds: 'configured-id',
			identifier: {
				value: 'product',
				product: 'id'
			}
		})

		expect(requests).toEqual([
			oauthRequest,
			searchRequest('filter=id%3A%22configured-id%22&offset=0&limit=20')
		])
		expect(result).toEqual([
			identifiedExampleProduct('configured-id', 'configured-key', 2, 'variant-key', 'variant-sku')
		])
	})

	test('getProduct reloads a legacy UUID with a custom identifier', async () => {
		const identifier = '11111111-1111-4111-8111-111111111111'
		const result = await codec.getProduct({
			id: identifier,
			identifier: {
				value: 'product',
				product: 'key'
			}
		})

		expect(requests).toEqual([
			oauthRequest,
			searchRequest(`filter=key%3A%22${identifier}%22&offset=0&limit=20`),
			searchRequest(`filter=id%3A%22${identifier}%22&offset=0&limit=20`)
		])
		expect(result).toEqual(
			identifiedExampleProduct(identifier, 'legacy-product', 1, 'legacy-variant', 'legacy-sku')
		)
	})

	test('getRawProducts', async () => {
		const result = await codec.getRawProducts({
			productIds: 'ExampleID'
		})

		expect(requests).toEqual([
			oauthRequest,
			searchRequest('filter=id%3A%22ExampleID%22&offset=0&limit=20')
		])

		expect(result).toEqual([
			ctoolsProduct('ExampleID')
		])
	})

	test('getRawProducts (multiple, one missing)', async () => {
		const result = await codec.getRawProducts({
			productIds: 'ExampleID,NotHere,ExampleID2'
		})

		expect(requests).toEqual([
			oauthRequest,
			searchRequest('filter=id%3A%22ExampleID%22%2C%22NotHere%22%2C%22ExampleID2%22&offset=0&limit=20')
		])

		expect(result).toEqual([
			ctoolsProduct('ExampleID'),
			null,
			ctoolsProduct('ExampleID2')
		])
	})

	test('getCategory', async () => {
		const category = await codec.getCategory({ slug: 'root-men' })

		expect(requests).toEqual([
			oauthRequest,
			categoriesRequest,
			searchRequest('filter=categories.id%3A+subtree%28%22men-id%22%29&offset=0&limit=20'),
			searchRequest('filter=categories.id%3A+subtree%28%22men-id%22%29&offset=20&limit=20')
		])

		expect(category.products.length).toEqual(30)

		expect(category).toEqual({
			children: [
				{
					children: [],
					id: 'mens-accessories-id',
					name: 'Men\'s Accessories',
					products: [],
					slug: 'mens-accessories',
					showInMenu: true,
				}
			],
			products: Array.from({length: 30}).map((_, index) => exampleProduct('Hit' + index)),
			id: 'men-id',
			name: 'Men',
			slug: 'root-men',
			showInMenu: true,
		})
	})

	test('getCategoryTree', async () => {
		const categoryTree = await codec.getCategoryTree({})

		expect(requests).toEqual([
			oauthRequest,
			categoriesRequest
		])

		expect(categoryTree).toEqual(exampleCategoryTree)
	})

	test('getCategoryTree localized', async () => {
		const codecLocalized = new CommercetoolsCodec({ ...flattenConfig(config), language: 'es' })
		await codecLocalized.init(new CommercetoolsCodecType())

		const categoryTree = await codecLocalized.getCategoryTree({})

		expect(requests).toEqual([
			oauthRequest,
			categoriesRequest
		])

		expect(categoryTree).toEqual(exampleCategoryTreeEs)
	})

	test('getCustomerGroups', async () => {
		const customerGroups = await codec.getCustomerGroups({})

		expect(customerGroups).toEqual(exampleCustomerGroups)

		expect(requests).toEqual([
			oauthRequest,
			customerGroupsRequest
		])
	})
})