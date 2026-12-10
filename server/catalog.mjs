export const colors = [
 ['Warm Linen','#DCCDBA'],['Oat Milk','#EAE1D0'],['Sandstone','#BA9B7E'],
 ['Clay Pot','#B6755D'],['Rose Dust','#C89E99'],['Soft Sage','#9CA78D'],
 ['Olive Grove','#727B55'],['Pine Shade','#4F665D'],['Coastal Mist','#A0B5BD'],
 ['Slate Blue','#72889E'],['Midnight Tide','#334D60'],['Charcoal','#45474A']
].map(([name,hex],i)=>({id:'shade-'+i,name,hex,brand:'Studio Palette',finish:'Matte',category:i<5?'Warm':i<8?'Earthy':'Cool'}));
export const patterns = [
 {id:'stripe',name:'Fine Stripe',style:'stripe',scale:48,description:'Soft vertical bands'},
 {id:'grid',name:'Woven Grid',style:'grid',scale:44,description:'A subtle grid texture'},
 {id:'arch',name:'Art Deco',style:'arch',scale:64,description:'Repeating semicircles'}
];
