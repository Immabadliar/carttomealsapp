import type {Item, Recipe} from './planner.ts'
type Row = [string, string, Recipe['scope'], number, string, string, string]
const rows: Row[] = [
  ['egg-tacos','Egg tacos','dinner',15,'tortilla:4 egg:6 cheese:40g salsa:40g','Warm the tortillas in a dry skillet. Beat and scramble the eggs until set.','Fill the tortillas with eggs, cheese and salsa.'],
  ['bean-quesadillas','Bean quesadillas','dinner',18,'tortilla:4 beans:240g cheese:80g salsa:40g','Mash the drained beans and spread them on two tortillas. Add cheese and cover with the other tortillas.','Toast both sides in a dry skillet until crisp. Slice and serve with salsa.'],
  ['bean-tostadas','Crispy bean tostadas','dinner',20,'tortilla:4 beans:240g salsa:40g','Toast the tortillas at 425°F until rigid, turning once.','Warm and mash the drained beans, then spoon them onto the crisp tortillas and top with salsa.'],
  ['soft-bean-tacos','Soft bean tacos','dinner',12,'tortilla:4 beans:240g salsa:40g','Warm drained beans and mash half of them.','Fold into warm tortillas and spoon salsa over each taco.'],
  ['banana-oats','Banana oatmeal','breakfast',10,'oats:100g milk:300ml banana:2','Simmer oats in milk until tender, stirring often.','Slice the bananas and divide them between the bowls.'],
  ['apple-oats','Apple cinnamon oats','breakfast',12,'oats:100g milk:300ml apple:2 cinnamon:2g','Dice apples and simmer with oats and milk.','Stir in the cinnamon once the oats are soft.'],
  ['berry-yogurt','Berry yogurt bowls','breakfast',5,'yogurt:340g berries:160g oats:40g','Dry-toast oats in a skillet and cool briefly.','Divide yogurt into bowls and layer with berries and oats.'],
  ['peanut-toast','Peanut butter banana toast','breakfast',7,'bread:4 banana:2 peanut_butter:40g','Toast the bread until golden.','Spread with peanut butter and top with sliced banana.'],
  ['spinach-eggs','Spinach and egg toast','breakfast',12,'bread:4 egg:4 spinach:60g','Wilt spinach in a nonstick skillet and scramble the eggs until set.','Spoon over four slices of toast.'],
  ['mushroom-omelet','Mushroom omelets','breakfast',15,'egg:4 mushroom:120g cheese:40g','Slice mushrooms thinly and cook until their moisture evaporates.','Pour in beaten eggs, cook until set and fold over the cheese.'],
  ['ricotta-toast','Ricotta and berry toast','breakfast',8,'bread:4 ricotta:160g berries:120g','Toast the bread.','Spread with ricotta and scatter the berries on top.'],
  ['apple-yogurt','Apple peanut yogurt','breakfast',6,'apple:2 yogurt:340g peanut_butter:32g','Core and dice the apples.','Stir peanut butter into the yogurt and fold in the fruit.'],
  ['tuna-toast','Tuna cucumber toast','lunch',10,'bread:4 tuna:160g cucumber:1 yogurt:40g','Drain tuna and stir with yogurt.','Spread on toast and top with thinly sliced cucumber.'],
  ['chickpea-salad','Chickpea tomato salad','lunch',10,'chickpeas:240g tomato:2 cucumber:1 lemon:1','Drain the chickpeas and dice the tomatoes and cucumber.','Toss with squeezed lemon juice.'],
  ['tomato-cheese','Tomato grilled cheese','lunch',12,'bread:4 cheese:100g tomato:1','Layer sliced cheese and tomato between slices of bread.','Toast in a covered nonstick skillet, then turn and toast the other side.'],
  ['hummus-wrap','Hummus cucumber wraps','lunch',8,'tortilla:2 hummus:140g cucumber:1 carrot:2','Cut the cucumber and carrots into matchsticks.','Spread hummus on tortillas, tuck in the vegetables and roll.'],
  ['lentil-carrot','Red lentil and carrot soup','lunch',30,'lentils:150g carrot:2 broth:650ml','Dice carrots and rinse the lentils.','Simmer them in broth until soft, then mash lightly with a spoon.'],
  ['corn-bean-bowl','Corn and bean rice bowls','lunch',25,'rice:140g corn:140g beans:240g salsa:60g','Cook rice according to its package instructions.','Warm corn and drained beans together and serve over the rice with salsa.'],
  ['egg-salad','Egg salad sandwiches','lunch',18,'bread:4 egg:4 yogurt:50g mustard:10g','Hard-boil the eggs for ten minutes and cool under running water.','Peel, chop and mix with yogurt and mustard. Spoon between bread slices.'],
  ['caprese','Caprese sandwiches','lunch',10,'bread:4 tomato:2 mozzarella:120g basil:8g','Slice tomatoes and mozzarella.','Layer them with torn basil on toasted bread.'],
  ['pea-pasta','Pea and ricotta pasta','dinner',20,'pasta:180g peas:160g ricotta:120g','Boil pasta and add peas for the final two minutes. Reserve some cooking water.','Drain and stir in ricotta with a splash of the cooking water.'],
  ['tomato-pasta','Tomato spinach pasta','dinner',24,'pasta:180g crushed_tomatoes:350g spinach:80g','Boil pasta according to the package. Simmer crushed tomatoes until thickened.','Wilt spinach in the sauce and toss with the drained pasta.'],
  ['salmon-potato','Salmon and crushed potatoes','dinner',34,'salmon:300g potato:4 lemon:1','Boil small potatoes until tender, then drain and crush.','Bake salmon at 400°F until it reaches 145°F internally. Serve with lemon and potatoes.'],
  ['chicken-rice','Chicken and broccoli rice','dinner',30,'chicken:300g rice:140g broccoli:200g soy_sauce:30ml','Cook the rice according to its package instructions.','Steam broccoli and sauté bite-sized chicken until it reaches 165°F. Toss with the rice and soy sauce.'],
  ['tofu-broccoli','Tofu broccoli bowls','dinner',28,'tofu:300g broccoli:200g rice:140g soy_sauce:30ml','Cook rice and press the tofu between towels before cubing.','Brown tofu in a nonstick skillet, steam the broccoli and serve both over rice with soy sauce.'],
  ['baked-bean-potato','Salsa bean baked potatoes','dinner',55,'potato:2 beans:240g salsa:80g','Pierce and bake potatoes at 425°F until tender.','Split them and fill with warmed drained beans and salsa.'],
  ['lemon-chickpeas','Lemon chickpeas and couscous','dinner',15,'couscous:140g chickpeas:240g lemon:1 spinach:80g','Prepare couscous according to the package.','Warm drained chickpeas, wilt the spinach and fold both into couscous with lemon juice.'],
  ['rice-eggs','Carrot and egg fried rice','dinner',24,'rice:140g egg:4 carrot:2 soy_sauce:25ml','Cook rice, spread on a tray briefly to release steam and finely dice carrots.','Sauté carrots, scramble eggs until set and stir in rice and soy sauce.'],
  ['sausage-cabbage','Sausage and cabbage skillet','dinner',28,'sausage:280g cabbage:350g mustard:12g','Slice fully cooked sausage and brown it in a wide skillet.','Add shredded cabbage and a splash of water. Cover until tender, then stir in mustard.'],
  ['mushroom-barley','Mushroom barley bowls','dinner',42,'barley:140g mushroom:200g broth:550ml','Simmer barley in broth until tender.','Brown sliced mushrooms separately and fold into the barley.'],
  ['carrot-chickpea','Roast carrots and chickpeas','dinner',35,'carrot:5 chickpeas:240g yogurt:120g cumin:3g','Cut carrots into thin wedges and toss with drained chickpeas and cumin.','Roast on parchment at 425°F until browned and serve with yogurt.'],
]
export const catalog: Recipe[] = rows.map(([id,name,scope,minutes,ingredients,...steps]) => ({
  id,name,scope,minutes,servings:2,steps,
  ingredients:ingredients.split(' ').map(token => {
    const [name, quantity] = token.split(':')
    return {name:name.replaceAll('_',' '), amount:Number.parseInt(quantity), unit:quantity.endsWith('ml') ? 'ml' : quantity.endsWith('g') ? 'g' : 'each'}
  }),
}))
export const fixture: Item[] = [
  {name:'tortilla',count:12,size:1,unit:'each'},
  {name:'egg',count:6,size:1,unit:'each'},
  {name:'beans',count:2,size:240,unit:'g'},
  {name:'cheese',count:1,size:120,unit:'g'},
  {name:'salsa',count:1,size:120,unit:'g'},
]
