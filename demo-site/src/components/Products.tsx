import { PlusIcon } from "./icons";

const products = [
  {
    id: "ethiopia",
    name: "Ethiopia Yirgacheffe",
    price: "€12",
    image: "/images/ethiopia.jpg",
    origin: "Gedeo, Ethiopia",
    notes: "Jasmine · Bergamot · Peach",
    roast: "Light roast",
    weight: "250 g",
    dark: false,
  },
  {
    id: "colombia",
    name: "Colombia Huila",
    price: "€11",
    image: "/images/colombia.jpg",
    origin: "Huila, Colombia",
    notes: "Red apple · Caramel · Cocoa",
    roast: "Medium roast",
    weight: "250 g",
    dark: true,
  },
];

export default function Products() {
  return (
    <section className="products-section" id="roasts" aria-labelledby="roasts-title">
      <div className="section-head">
        <div>
          <p className="eyebrow">Fresh off the roaster</p>
          <h2 id="roasts-title">This week&apos;s roasts</h2>
        </div>
        <p className="section-intro">Two single origins, roasted in small batches and shipped within 48 hours.</p>
      </div>
      <div className="products">
        {products.map((product) => (
          <article className={`product-card${product.dark ? " product-card-dark" : ""}`} key={product.id}>
            <div className="product-media">
              <img src={product.image} width="900" height="900" />
              <span className="product-badge">{product.roast}</span>
            </div>
            <div className="product-body">
              <p className="product-origin">{product.origin}</p>
              <h3>{product.name}</h3>
              <p className="product-notes">{product.notes}</p>
              <div className="product-foot">
                <p className="product-price">
                  {product.price} <span>/ {product.weight}</span>
                </p>
                <button type="button" className="plus-button">
                  <PlusIcon />
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
