// Share only the two visible messages, without editor context or other metadata.
export function exchangeText({ question, answer }) {
  return "You\n" + question + "\n\nAI Assistance\n" + answer;
}
