import { describe, expect, it } from 'vitest'
import { guessCategory } from './guessCategory'

describe('guessCategory', () => {
  it.each([
    ['Dinner', 'food'],
    ['BigBasket order', 'cart'],
    ['Uber to the airport', 'car'],
    ['December RENT', 'home'],
    ['Wi-Fi, electricity', 'flash'],
    ['Netflix', 'movie'],
    ['Flight to Goa', 'airplane'],
    ["Asha's birthday", 'gift'],
  ])('%s', (text, icon) => {
    expect(guessCategory(text)).toBe(icon)
  })

  it('takes the first word it knows', () => {
    expect(guessCategory('Lunch after the movie')).toBe('food')
  })

  it.each(['', '   ', 'Card payment', 'Carrom board', 'दूध', '1234'])('says nothing about "%s"', (text) => {
    expect(guessCategory(text)).toBeUndefined()
  })
})
