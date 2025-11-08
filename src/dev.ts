import { MigrosAPI } from "./api/MigrosAPI";
import fs from "fs";

(async () => {
  const response = await MigrosAPI.account.oauth2.getGuestToken();
  // const products = await MigrosAPI.products.productStock.getProductSupply(
  //   {
  //     pids: "100024405",
  //     costCenterIds: "0150180",
  //   },
  //   { leshopch: response.token },
  // );
  const products = await MigrosAPI.products.productSearch.searchProduct({
    query: "trauben",
  }, {
    leshopch: response.token,
  });

  const productCards = await MigrosAPI.products.productDisplay.getProductCards({
  productFilter: {
    uids: products.productIds
  }
  }, {
    leshopch: response.token,
  });

  const firsrProductCardUid = productCards[0].uid;
  
  const productCardsJson = JSON.stringify(productCards, null, 2);
  fs.writeFileSync("product-cards.json", productCardsJson);

  const nearbyStores = await MigrosAPI.stores.searchStores({
    query: "Sargans",
  }, {
    leshopch: response.token,
  });

  const costCenterIds = nearbyStores.map((store: any) => store.costCenterId);

  const productAvailability = await MigrosAPI.products.productStock.getProductSupply({
    pids: firsrProductCardUid,
    costCenterIds: costCenterIds,
  }, {
    leshopch: response.token,
  });

  const productAvailabilityJson = JSON.stringify(productAvailability, null, 2);
  fs.writeFileSync("product-availability.json", productAvailabilityJson);

})();
