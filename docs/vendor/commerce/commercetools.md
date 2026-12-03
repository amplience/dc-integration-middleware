# CommerceTools

## `commerceToolsCodec`
Location: `src/codec/codecs/commercetools`

Connects to a commercetools instance.

See the [CORS](../../../README.md#cors-support-table) / [Server](../../../README.md#server-support-table) support tables for more information

### Configuration

```json
{
    "vendor": "commercetools",
    "codec_params": {
        "project": "<ct project key>",
        "language": "<language to prioritise>",
        "client_id": "<ct client id>",
        "client_secret": "<ct client secret>",
        "auth_url": "<ct auth url",
        "api_url": "<ct api url>",
        "scope": "<list of scopes>"
    }
}
```

## Configuration on the vendor side

You can create new API credentials in the `Settings > Developer settings` and then go to `Create new API client`.

![](../../media/commercetoolsA.png)

Next you can select the required scopes:

- `Categories`
- `Customer groups`
- `Products (published)`

![](../../media/commercetoolsB.png)

You can then access the credentials (one time) with all the required properties:

![](../../media/commercetoolsC.png)

> Note: This integration uses the [Product Projection Search API HTTP API](https://docs.commercetools.com/api/projects/products-search) from CommerceTools. Please follow steps in their documentation to ensure that this is enabled (ie indexing enabled)

## Product and variant identifiers

For `getProducts`, Commercetools supports Product ID/key lookup and Variant
ID/key/SKU lookup when an `identifier` configuration is supplied. Product and
Variant keys are included in normalized results for configured requests.

```ts
await commerceApi.getProducts({
    productIds: 'product-key,another-product-key',
    identifier: {
        value: 'product',
        product: 'key',
        variant: 'key'
    }
})
```

Set `value` to `variant` to look up the requested values by the configured
Variant identifier. Results retain the requested order and missing values are
returned as `null`. A Product UUID is retried as a Product ID so content saved
before changing to keys can still be reloaded.

Commercetools search requests are capped at 10,000 entities. Pagination stops
at that ceiling and never requests an offset beyond it; the returned `total` is
also capped at 10,000.
