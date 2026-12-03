import { 
	Category, 
	ClientCredentialProperties, 
	ClientCredentialsConfiguration, 
	CommerceAPI, 
	CommonArgs, 
	GetProductsArgs, 
	Identifiable, 
	IdentifierConfig,
	OAuthRestClient, 
	OAuthRestClientInterface, 
	Product
} from '../../../../common'
import _ from 'lodash'
import { CodecPropertyConfig, CommerceCodecType, CommerceCodec } from '../../core'
import { StringProperty } from '../../../cms-property-types'
import { Attribute, CTCategory, CTProduct, CTVariant, Localizable } from './types'
import { formatMoneyString, quoteProductIdString } from '../../../../common/util'
import { getPageByQuery, paginate, paginateArgs } from '../../pagination'
import { catchAxiosErrors } from '../../codec-error'
import { getProductsArgError, logResponse } from '../../common'

const entityLimit = 10000

/**
 * Commercetools Codec config properties
 */
type CodecConfig = ClientCredentialsConfiguration & {
    project: StringProperty
    scope: StringProperty
}

/**
 * Commerce Codec Type that integrates with Commercetools.
 */
export class CommercetoolsCodecType extends CommerceCodecType {

	/**
	 * @inheritdoc
	 */
	get vendor(): string {
		return 'commercetools'
	}

	/**
	 * @inheritdoc
	 */
	get properties(): CodecConfig {
		return {
			...ClientCredentialProperties,
			project: {
				title: 'project key',
				type: 'string',
				minLength: 1
			},
			scope: {
				title: 'scope',
				type: 'string',
				maxLength: 1000
			}
		}
	}

	/**
	 * @inheritdoc
	 */
	async getApi(config: CodecPropertyConfig<CodecConfig>): Promise<CommerceAPI> {
		return await new CommercetoolsCodec(config).init(this)
	}
}

/**
 * Convert a localized string using the locale in args.
 * @param localizable Localizable string object
 * @param args Method arguments that contain the language
 */
const localize = (localizable: Localizable, args: CommonArgs): string => {
	return localizable[args.language] ?? localizable.en ?? localizable[Object.keys(localizable).sort()[0]]
}

/**
 * Generates a method to get an attribute's value using the method arguments.
 * @param args Method arguments
 * @returns Method to get an attribute's value
 */
const getAttributeValue = (args: CommonArgs) => (attribute: Attribute): string => {
	if (typeof attribute.value === 'string') {
		return attribute.value
	}
	else if (typeof attribute.value.label === 'string') {
		return attribute.value.label
	}
	else if (attribute.value.label) {
		return localize(attribute.value.label, args)
	}
	else {
		return localize(attribute.value, args)
	}
}

/**
 * Find the local price of a variant from the method arguments.
 * @param variant Commercetools variant
 * @param args Method arguments
 * @returns The price of a variant
 */
const findPrice = (variant: CTVariant, args: CommonArgs): string => {
	const price = variant.prices &&
        (variant.prices.find(price => price.country === args.country && price.value.currencyCode === args.currency) ||
            variant.prices.find(price => price.value.currencyCode === args.currency) ||
            _.first(variant.prices))

	if (!price) {
		return '--'
	}
	else {
		return formatMoneyString((price.value.centAmount / Math.pow(10, price.value.fractionDigits)), args)
	}
}

/**
 * Map a Commercetools category to a common category.
 * @param category Commercetools category
 * @param categories All Commercetools categories
 * @param args Method arguments
 * @returns Category
 */
const mapCategory = (category: CTCategory, categories: CTCategory[], args: CommonArgs): Category => {
	return {
		id: category.id,
		name: localize(category.name, args),
		slug: localize(category.slug, args),
		children: categories.filter(cat => cat.parent?.id === category.id).map(cat => mapCategory(cat, categories, args)),
		products: [],
		showInMenu: true
	}
}

/**
 * Generates a method to map a Commercetools product to the common product type.
 * @param args Commercetools product
 * @returns Method to map a Commercetools product to a common one
 */
const mapProduct = (args: GetProductsArgs) => (product: CTProduct | null): (Product | null) => {
	if (!product) {
		return null
	}

	const includesMasterVariant = args.identifier?.value === 'variant' || args.identifier?.product === 'key'
	const variants = includesMasterVariant ?
		[product.masterVariant, ...product.variants] :
		(_.isEmpty(product.variants) ? [product.masterVariant] : product.variants)

	return {
		id: product.id,
		...(args.identifier && product.key !== undefined ? { key: product.key } : {}),
		name: localize(product.name, args),
		longDescription: product.description && localize(product.description, args),
		shortDescription: product.description && localize(product.description, args),
		slug: localize(product.slug, args),
		variants: variants.map(mapVariant(args)),
		categories: []
	}
}

/**
 * Generates a method to map a Commercetools variant to the common variant type.
 * @param args Commercetools variant
 * @returns Method to map a Commercetools variant to a common one
 */
const mapVariant = (args: GetProductsArgs) => (variant: CTVariant) => {
	return {
		id: `${variant.id}`,
		...(args.identifier && variant.key !== undefined ? { key: variant.key } : {}),
		sku: variant.sku ?? '',
		images: variant.images,
		listPrice: findPrice(variant, args),

		// todo: get discounted price
		salePrice: findPrice(variant, args),
		attributes: _.zipObject(variant.attributes.map(a => a.name), variant.attributes.map(getAttributeValue(args)))
	}
}

type ResolvedProductIdentifier = {
	filter: string
	getValues: (product: CTProduct) => (string | number | undefined)[]
	quoteValues: boolean
}

const resolveProductIdentifier = (identifier?: IdentifierConfig): ResolvedProductIdentifier => {
	const value = identifier?.value ?? 'product'

	if (value === 'variant') {
		const field = identifier?.variant ?? 'sku'

		return {
			filter: `variants.${field}`,
			getValues: product => [product.masterVariant, ...product.variants]
				.map(variant => variant?.[field]),
			quoteValues: field !== 'id'
		}
	}

	const field = identifier?.product ?? 'id'

	return {
		filter: field,
		getValues: product => [product[field]],
		quoteValues: true
	}
}

const matchProductsByIdentifier = (
	values: string[],
	products: CTProduct[],
	getValues: (product: CTProduct) => (string | number | undefined)[]
): (CTProduct | null)[] =>
	values.map(value => products.find(product =>
		getValues(product).some(identifier => identifier != null && `${identifier}` === value)
	) ?? null)

const isUuid = (value: string) =>
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)

const formatFilterValues = (values: string, quoteValues: boolean) =>
	quoteValues ? quoteProductIdString(values) : values

type ProductPage = {
	data: CTProduct[]
	total: number
}

const addPageParameters = (url: string, offset: number, limit: number): string => {
	const urlObject = new URL(`http://a${url}`)
	urlObject.searchParams.append('offset', `${offset}`)
	urlObject.searchParams.append('limit', `${limit}`)
	return urlObject.toString().substring(8)
}

const paginateProducts = async (
	requestPage: (page: number, pageSize: number) => Promise<ProductPage>,
	args: GetProductsArgs
): Promise<CTProduct[]> => {
	const pageSize = Number(args.pageSize ?? 20)
	const pageNum = Number(args.pageNum ?? 0)
	const pageCount = args.pageCount == null ? undefined : Number(args.pageCount)
	const startOffset = pageNum * pageSize
	const remaining = Math.max(entityLimit - startOffset, 0)
	const pageLimit = Math.ceil(remaining / pageSize)
	const limitedPageCount = pageCount == null ? pageLimit : Math.min(pageCount, pageLimit)

	if (limitedPageCount === 0) {
		args.pageSize = pageSize
		args.pageNum = pageNum
		args.total = entityLimit
		return []
	}

	const paginationArgs = {
		...args,
		pageCount: limitedPageCount
	}
	const products = await paginateArgs<CTProduct>(requestPage, paginationArgs)

	args.pageSize = paginationArgs.pageSize
	args.pageNum = paginationArgs.pageNum
	args.total = paginationArgs.total

	if (pageCount != null) {
		args.pageCount = pageCount
	}

	return products
}

/**
 * Commerce Codec that integrates with Commercetools.
 */
export class CommercetoolsCodec extends CommerceCodec {
	declare config: CodecPropertyConfig<CodecConfig>
	rest: OAuthRestClientInterface

	getPage = getPageByQuery('offset', 'limit', 'total', 'results')

	getProductPage = (url: string) => async (page: number, pageSize: number): Promise<ProductPage> => {
		const offset = page * pageSize
		const remaining = Math.max(entityLimit - offset, 0)

		if (remaining === 0) {
			return {
				data: [],
				total: entityLimit
			}
		}

		const limit = Math.min(pageSize, remaining)
		const requestUrl = addPageParameters(url, offset, limit)
		const response = await this.rest.get({ url: requestUrl })

		logResponse('get', requestUrl, response)

		return {
			data: response?.results ?? [],
			total: Math.min(response?.total ?? 0, entityLimit)
		}
	}

	/**
	 * @inheritdoc
	 */
	async init(codecType: CommerceCodecType): Promise<CommerceCodec> {
		this.rest = OAuthRestClient({
			api_url: `${this.config.api_url}/${this.config.project}`,
			auth_url: `${this.config.auth_url}?grant_type=client_credentials`
		}, {

		}, {
			auth: {
				username: this.config.client_id,
				password: this.config.client_secret
			}
		})
		return await super.init(codecType)
	}

	/**
	 * @inheritdoc
	 */
	async cacheCategoryTree(): Promise<void> {
		const categories: CTCategory[] = (await paginate<CTCategory>(this.getPage(this.rest, '/categories'), 500)).result
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const args = this.config as any
		const rootCats: string[] = categories
			.filter(cat => cat.parent?.typeId !== 'category')
			.map(cat => localize(cat.slug, args))
		const mapped: Category[] = categories.map(cat => mapCategory(cat, categories, args))
		this.categoryTree = mapped.filter(cat => rootCats.includes(cat.slug))
	}

	/**
	 * Fetches data from the OAuth authenticated client.
	 * @param url URL to fetch data from
	 * @returns Response data
	 */
	async fetch(url: string) {
		return await catchAxiosErrors(async () => (await this.rest.get({ url })).results)
	}

	/**
	 * @inheritdoc
	 */
	async getRawProducts(args: GetProductsArgs, method = 'getRawProducts'): Promise<(CTProduct | null)[]> {
		let products: (CTProduct | null)[] = []

		if (args.productIds === '') {
			products = []
		} else if (args.productIds) {
			const identifiers = args.productIds.split(',')
			const resolvedIdentifier = resolveProductIdentifier(args.identifier)
			const lookupIdentifiers = identifiers.filter(identifier => identifier.length > 0)
			const filterValues = formatFilterValues(lookupIdentifiers.join(','), resolvedIdentifier.quoteValues)
			const foundProducts = lookupIdentifiers.length > 0 ?
				await paginateProducts(
					this.getProductPage(`/product-projections/search?filter=${resolvedIdentifier.filter}:${filterValues}`),
					args
				) :
				[]

			products = matchProductsByIdentifier(identifiers, foundProducts, resolvedIdentifier.getValues)

			const missingLegacyIds = identifiers.filter((identifier, index) =>
				products[index] == null &&
				isUuid(identifier) &&
				resolvedIdentifier.filter !== 'id'
			)

			if (missingLegacyIds.length > 0) {
				const legacyProducts = await paginateProducts(
					this.getProductPage(`/product-projections/search?filter=id:${quoteProductIdString(missingLegacyIds.join(','))}`),
					args
				)

				products = products.map((product, index) =>
					product ?? legacyProducts.find(legacyProduct => legacyProduct.id === identifiers[index]) ?? null
				)
			}
		} else if (args.keyword) {
			products = await paginateProducts(
				this.getProductPage(`/product-projections/search?text.en="${args.keyword}"`),
				args
			)
		} else if (args.category) {
			products = await paginateProducts(
				this.getProductPage(`/product-projections/search?filter=categories.id: subtree("${args.category.id}")`),
				args
			)
		} else {
			throw getProductsArgError(method)
		}

		return products
	}

	/**
	 * @inheritdoc
	 */
	async getProducts(args: GetProductsArgs): Promise<Product[]> {
		return (await this.getRawProducts(args, 'getProducts')).map(mapProduct(args))
	}

	/**
	 * @inheritdoc
	 */
	async getCustomerGroups(args: CommonArgs): Promise<Identifiable[]> {
		return (await paginate<Identifiable>(this.getPage(this.rest, '/customer-groups'))).result
	}
}

export default CommercetoolsCodecType
// registerCodec(new CommercetoolsCodecType())