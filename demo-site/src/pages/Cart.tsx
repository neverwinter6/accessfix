const items = [
  {
    id: "ethiopia",
    name: "Ethiopia Yirgacheffe",
    meta: "250 g · Light roast",
    price: "€12",
    image: "/images/ethiopia.jpg",
  },
  {
    id: "colombia",
    name: "Colombia Huila",
    meta: "250 g · Medium roast",
    price: "€11",
    image: "/images/colombia.jpg",
  },
];

export default function Cart() {
  return (
    <main className="page cart-page" id="main">
      <div className="page-head">
        <p className="eyebrow">Your order</p>
        <h1>Your cart</h1>
        <p className="lead">Two bags of coffee, ready when you are.</p>
      </div>
      <div className="cart-layout">
        <section aria-labelledby="cart-items-title">
          <h2 id="cart-items-title">In your bag</h2>
          <ul className="cart-items">
            {items.map((item) => (
              <li className="cart-item" key={item.id}>
                <img src={item.image} alt={`${item.name} coffee beans`} width="900" height="900" />
                <div className="cart-item-info">
                  <h3>{item.name}</h3>
                  <p>{item.meta}</p>
                  <p className="cart-item-price">{item.price}</p>
                </div>
                <button type="button" className="text-button" aria-label={`Remove ${item.name} from cart`}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </section>
        <aside className="cart-summary" aria-labelledby="summary-title">
          <h2 id="summary-title">Summary</h2>
          <dl>
            <div>
              <dt>Subtotal</dt>
              <dd>€23</dd>
            </div>
            <div>
              <dt>Shipping</dt>
              <dd>Free</dd>
            </div>
            <div className="total">
              <dt>Total</dt>
              <dd>€23</dd>
            </div>
          </dl>
          <button type="button" className="button button-light">
            Continue to checkout
          </button>
          <p className="fine-print">Free shipping on orders over €35. Roasted and shipped every Monday.</p>
          <a href="/#roasts">Add another coffee</a>
        </aside>
      </div>
    </main>
  );
}
