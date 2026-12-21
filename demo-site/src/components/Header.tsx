import { CartIcon, SearchIcon, UserIcon } from "./icons";

export default function Header() {
  return (
    <header>
      <a href="/">
        <img src="/logo.svg" width="160" height="40" />
      </a>
      <div className="search">
        <input type="search" />
        <button type="button">
          <SearchIcon />
        </button>
      </div>
      <nav>
        <a href="/account">
          <UserIcon />
        </a>
        <a href="/cart">
          <CartIcon />
        </a>
      </nav>
    </header>
  );
}
