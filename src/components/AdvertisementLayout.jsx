import "./AdvertisementLayout.css";

function AdvertisementLayout({ children }) {
  return (
    <div className="advertisement-layout">
      <div className="advertisement-main">{children}</div>
      <div className="advertisement-sidebar advertisement-left" aria-hidden="true">Ad space</div>
      <div className="advertisement-sidebar advertisement-right" aria-hidden="true">Ad space</div>
    </div>
  );
}

export default AdvertisementLayout;
