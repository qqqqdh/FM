'use strict';
// Older transaction tests check completed cash flows; the auction tests separately check every pending stage.
module.exports=function completeDeal(G,s,...args){
  let r=G.deal(s,...args);if(!r.pending)return r;
  const id=args[0];while(G.auctionOf(s,id)?.round<3)G.advanceTransferAuction(s,id);
  return G.advanceTransferAuction(s,id);
};
