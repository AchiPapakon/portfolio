// Accumulate products before adding them to the running total.
const calculate = (expression: string): number => {
    const token = /([+\-*/]?)(\d+(?:\.\d*)?(?:e[+-]?\d+)?)/y;
    let total = 0;
    let term = 0;
    if (!expression || /^[*/]/.test(expression)) return NaN;

    while (token.lastIndex < expression.length) {
        const match = token.exec(expression);
        if (!match || (match.index && !match[1])) return NaN;
        const [, operator, digits] = match;
        const value = Number(digits);
        if (operator === '*') term *= value;
        else if (operator === '/') term /= value;
        else {
            total += term;
            term = operator === '-' ? -value : value;
        }
    }
    return total + term;
};

export default calculate;
