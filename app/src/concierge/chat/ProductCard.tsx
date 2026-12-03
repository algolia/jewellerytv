import type { RecommendItemComponentProps, RecordWithObjectID } from 'instantsearch-ui-components';

/** The record fields a chat tile reads, from the catalogue or the on-air indices. */
export type JtvRecord = {
  Catalog_TitleDescription?: string | null;
  Media_Images?: string[] | null;
  // On-air records use their own name/image fields; their objectID is still the catalogue SKU.
  name?: string | null;
  image?: string | null;
  imageLarge?: string | null;
};

export type JtvHit = RecordWithObjectID<JtvRecord>;

/**
 * A chat product tile: the photo only, linking to the product page. No name or
 * price is shown (JTV's call); the name is the alt text and link label.
 */
export function ProductCard({ item }: RecommendItemComponentProps<JtvHit>) {
  const image = item.Media_Images?.[0] || item.imageLarge || item.image || undefined;
  const name = item.Catalog_TitleDescription || item.name || '';
  return (
    <a
      className="jtv-chat-card"
      href={`/product/${encodeURIComponent(item.objectID)}`}
      // No visible text, so the link needs a name even when the image fails.
      aria-label={name || item.objectID}
    >
      <span className="jtv-chat-card-image">
        {image ? <img src={image} alt={name} loading="lazy" /> : <span>Image unavailable</span>}
      </span>
    </a>
  );
}

export default ProductCard;
