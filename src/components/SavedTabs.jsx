
import { NavLink } from "react-router-dom";
import "./SavedTabs.css";

function SavedTabs() {
  return (
    <nav className="saved-tabs" aria-label="Saved content">
      <NavLink
        to="/saved"
        end
        className={({ isActive }) =>
          `saved-tab ${isActive ? "is-active" : ""}`
        }
      >
        Saved Items
      </NavLink>

      <NavLink
        to="/saved-searches"
        className={({ isActive }) =>
          `saved-tab ${isActive ? "is-active" : ""}`
        }
      >
        Saved Searches
      </NavLink>
    </nav>
  );
}

export default SavedTabs;

