// Suggests a category while the user types what an expense was for, such as "Uber" or "Dinner".
// The keys are the icon names of the standard categories, which stay the same in every database.
// Whole words only, so "car" does not match "card".

const WORDS: Record<string, string> = {
  food:
    'food breakfast lunch dinner brunch snack snacks tea chai coffee cafe restaurant hotel biryani pizza burger dosa idli thali samosa momos ' +
    'icecream dessert cake bakery swiggy zomato eatclub dominos kfc mcdonalds starbucks bar beer drinks juice tiffin canteen mess bbq buffet',
  cart:
    'grocery groceries vegetables veggies sabzi fruits milk bread eggs rice atta dal kirana supermarket bigbasket blinkit zepto instamart dmart ' +
    'jiomart reliance water',
  car:
    'uber ola rapido cab taxi auto rickshaw metro bus petrol diesel fuel cng parking toll fastag bike scooter car namma yatri transport commute',
  home: 'rent deposit maintenance maid cook plumber electrician carpenter furniture cleaning society flat house',
  flash: 'electricity power bill bills wifi internet broadband recharge mobile phone gas cylinder jio airtel bsnl dth utility utilities',
  shopping: 'shopping amazon flipkart myntra ajio meesho nykaa clothes shirt shoes jeans dress saree kurta jacket watch electronics',
  movie: 'movie movies cinema netflix hotstar prime spotify youtube concert game games gaming bowling party pub club pvr inox bookmyshow subscription',
  heart: 'doctor medicine medicines pharmacy hospital clinic dentist gym yoga health apollo pharmeasy test checkup salon haircut',
  airplane: 'flight flights train trek trip irctc makemytrip goibibo airbnb oyo hostel resort stay travel visa luggage ferry safari cruise',
  school: 'school college tuition course courses book books fees exam udemy coursera stationery class classes',
  gift: 'gift gifts birthday wedding anniversary donation present flowers rakhi shagun',
}
const ICON_OF = new Map(Object.entries(WORDS).flatMap(([icon, words]) => words.split(' ').map((word) => [word, icon] as const)))

/** The icon name of the category that fits best, or undefined. The first word that is known wins. */
export function guessCategory(text: string): string | undefined {
  for (const word of text.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    const icon = ICON_OF.get(word)
    if (icon) return icon
  }
  return undefined
}
