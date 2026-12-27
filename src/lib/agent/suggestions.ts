export type TimeSuggestion = {
  period: string;
  label: string;
  suggestions: string[];
};

/** Returns IST time-of-day aware prompt suggestions for Genie's empty state. */
export function getTimeOfDaySuggestions(now: Date = new Date()): TimeSuggestion {
  const hourStr = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    hour12: false,
  }).format(now);
  const hour = Number(hourStr) % 24;

  if (hour >= 5 && hour < 11) {
    return {
      period: 'Morning',
      label: 'Breakfast picks',
      suggestions: [
        'Light masala dosa under ₹250',
        'Idli breakfast without peanuts',
        'Subah ka healthy breakfast under ₹300',
        'A sweet dessert under ₹150',
      ],
    };
  }
  if (hour >= 11 && hour < 16) {
    return {
      period: 'Afternoon',
      label: 'Lunch picks',
      suggestions: [
        'Order something spicy under ₹300, no peanuts',
        'A light Jain lunch',
        'Chicken biryani for two',
        'Kuch Veg thali under ₹300',
      ],
    };
  }
  if (hour >= 16 && hour < 19) {
    return {
      period: 'Evening',
      label: 'Evening snacks',
      suggestions: [
        'Spicy chaat or momos under ₹250',
        'A dessert under ₹150',
        'Mujhe kuch teekha chahiye under ₹300',
        'Light roll or vada pav under ₹200',
      ],
    };
  }
  if (hour >= 19 && hour < 23) {
    return {
      period: 'Evening',
      label: 'Dinner picks',
      suggestions: [
        'Order something spicy under ₹300, no peanuts',
        'Paneer biryani for two',
        'A light Jain dinner',
        'Kuch spicy Chinese under ₹350',
      ],
    };
  }
  return {
    period: 'Late night',
    label: 'Quick bites',
    suggestions: [
      'Something spicy under ₹300',
      'Chicken biryani under ₹400',
      'A dessert under ₹150',
      'Quick momos or noodles under ₹250',
    ],
  };
}
