import { CartIcon, SearchIcon, UserIcon } from "./icons";

export default function Header() {
  return (
    <header className="site-header">
      <div className="header-inner">
        <a className="logo" href="/">
          <img src="/logo.svg" width="220" height="44" />
        </a>
        <nav className="primary-nav" aria-label="Main">
          <a href="/#roasts">Coffee</a>
          <a href="/#story">Our story</a>
          <a href="/contact">Visit</a>
        </nav>
        <div className="header-actions">
          <div className="search">
            <input type="search" />
            <button type="button">
              <SearchIcon />
            </button>
          </div>
          <a className="icon-link" href="/account">
            <UserIcon />
          </a>
          <a className="icon-link" href="/cart">
            <CartIcon />
          </a>
          <a className="header-cta" href="/#roasts">
            Shop coffee
          </a>
        </div>
      </div>
    </header>
  );
}
