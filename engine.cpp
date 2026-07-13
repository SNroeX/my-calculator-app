#include <string>
#include <vector>
#include <cmath>
#include <sstream>
#include <stdexcept>
#include <cctype>
#include <iomanip>
#include <emscripten/bind.h>

const double PI = 3.14159265358979323846;
const double E  = 2.71828182845904523536;

class Calculator {
private:
    double memory = 0.0;
    std::vector<std::string> history;

    struct ParserState {
        const std::string& str;
        size_t pos = 0;

        char peek() {
            if (pos < str.length()) return str[pos];
            return '\0';
        }

        char get() {
            if (pos < str.length()) return str[pos++];
            return '\0';
        }

        void skipWhitespace() {
            while (pos < str.length() && std::isspace(static_cast<unsigned char>(str[pos]))) {
                pos++;
            }
        }
    };

    double parseExpression(ParserState& state);
    double parseTerm(ParserState& state);
    double parseFactor(ParserState& state);
    double parsePrimary(ParserState& state);

public:
    Calculator() = default;

    std::string evaluate(const std::string& expression) {
        try {
            ParserState state{expression, 0};
            state.skipWhitespace();
            if (state.peek() == '\0') {
                return "0";
            }
            double result = parseExpression(state);
            state.skipWhitespace();
            if (state.peek() != '\0') {
                throw std::runtime_error("Unexpected character: '" + std::string(1, state.peek()) + "'");
            }

            // Format result nicely with up to 12 digits of precision
            std::stringstream ss;
            ss << std::setprecision(12) << result;
            std::string resultStr = ss.str();
            
            // Format scientific notation e+ or e- for readability if necessary
            // e.g. replacing 'e+09' with 'e+9'
            size_t ePos = resultStr.find('e');
            if (ePos != std::string::npos) {
                // simple cleanup if it matches e+0x or e-0x
                if (ePos + 2 < resultStr.length() && (resultStr[ePos+1] == '+' || resultStr[ePos+1] == '-') && resultStr[ePos+2] == '0') {
                    resultStr.erase(ePos + 2, 1);
                }
            }

            // Add to history
            history.push_back(expression + " = " + resultStr);
            if (history.size() > 50) {
                history.erase(history.begin());
            }

            return resultStr;
        } catch (const std::exception& e) {
            return std::string("Error: ") + e.what();
        }
    }

    void clearHistory() {
        history.clear();
    }

    std::string getHistory() {
        std::stringstream ss;
        for (int i = static_cast<int>(history.size()) - 1; i >= 0; --i) {
            ss << history[i];
            if (i > 0) ss << ";";
        }
        return ss.str();
    }

    double getMemory() const {
        return memory;
    }

    void setMemory(double val) {
        memory = val;
    }

    void addToMemory(double val) {
        memory += val;
    }

    void subtractFromMemory(double val) {
        memory -= val;
    }

    void clearMemory() {
        memory = 0.0;
    }
};

double Calculator::parseExpression(ParserState& state) {
    double val = parseTerm(state);
    while (true) {
        state.skipWhitespace();
        char op = state.peek();
        if (op == '+' || op == '-') {
            state.get(); // consume operator
            double nextVal = parseTerm(state);
            if (op == '+') val += nextVal;
            else val -= nextVal;
        } else {
            break;
        }
    }
    return val;
}

double Calculator::parseTerm(ParserState& state) {
    double val = parseFactor(state);
    while (true) {
        state.skipWhitespace();
        char op = state.peek();
        if (op == '*' || op == '/') {
            state.get(); // consume operator
            double nextVal = parseFactor(state);
            if (op == '*') {
                val *= nextVal;
            } else {
                if (nextVal == 0.0) {
                    throw std::runtime_error("Division by zero");
                }
                val /= nextVal;
            }
        } else {
            break;
        }
    }
    return val;
}

double Calculator::parseFactor(ParserState& state) {
    double val = parsePrimary(state);
    state.skipWhitespace();
    if (state.peek() == '^') {
        state.get(); // consume '^'
        double exponent = parseFactor(state); // right-associative
        val = std::pow(val, exponent);
    }
    return val;
}

double Calculator::parsePrimary(ParserState& state) {
    state.skipWhitespace();
    char c = state.peek();

    // Handle unary operations
    if (c == '+') {
        state.get();
        return parsePrimary(state);
    }
    if (c == '-') {
        state.get();
        return -parsePrimary(state);
    }

    // Handle parentheses
    if (c == '(') {
        state.get(); // consume '('
        double val = parseExpression(state);
        state.skipWhitespace();
        if (state.get() != ')') {
            throw std::runtime_error("Missing closing parenthesis");
        }
        return val;
    }

    // Handle function names and constants
    if (std::isalpha(static_cast<unsigned char>(c))) {
        std::string name;
        while (std::isalpha(static_cast<unsigned char>(state.peek()))) {
            name += state.get();
        }
        state.skipWhitespace();

        // Constants
        if (name == "pi" || name == "PI" || name == "Pi" || name == "PI_VAL") {
            return PI;
        }
        if (name == "e" || name == "E") {
            return E;
        }

        // Functions must be followed by a parenthesis
        if (state.peek() != '(') {
            throw std::runtime_error("Expected '(' after function name '" + name + "'");
        }
        state.get(); // consume '('
        double arg = parseExpression(state);
        state.skipWhitespace();
        if (state.get() != ')') {
            throw std::runtime_error("Missing closing parenthesis for function '" + name + "'");
        }

        if (name == "sin") return std::sin(arg);
        if (name == "cos") return std::cos(arg);
        if (name == "tan") return std::tan(arg);
        if (name == "sqrt") {
            if (arg < 0.0) throw std::runtime_error("Square root of negative number");
            return std::sqrt(arg);
        }
        if (name == "log") {
            if (arg <= 0.0) throw std::runtime_error("Log of non-positive number");
            return std::log10(arg);
        }
        if (name == "ln") {
            if (arg <= 0.0) throw std::runtime_error("Log of non-positive number");
            return std::log(arg);
        }
        if (name == "abs") return std::abs(arg);

        throw std::runtime_error("Unknown function or constant '" + name + "'");
    }

    // Handle numeric literals
    if (std::isdigit(static_cast<unsigned char>(c)) || c == '.') {
        std::string numStr;
        bool hasDot = false;
        while (std::isdigit(static_cast<unsigned char>(state.peek())) || state.peek() == '.') {
            char nextC = state.peek();
            if (nextC == '.') {
                if (hasDot) {
                    throw std::runtime_error("Multiple decimal points in a number");
                }
                hasDot = true;
            }
            numStr += state.get();
        }

        std::stringstream ss(numStr);
        double val;
        ss >> val;
        return val;
    }

    throw std::runtime_error("Invalid character '" + std::string(1, c) + "' in expression");
}

using namespace emscripten;

EMSCRIPTEN_BINDINGS(calculator_module) {
    class_<Calculator>("Calculator")
        .constructor()
        .method("evaluate", &Calculator::evaluate)
        .method("clearHistory", &Calculator::clearHistory)
        .method("getHistory", &Calculator::getHistory)
        .method("getMemory", &Calculator::getMemory)
        .method("setMemory", &Calculator::setMemory)
        .method("addToMemory", &Calculator::addToMemory)
        .method("subtractFromMemory", &Calculator::subtractFromMemory)
        .method("clearMemory", &Calculator::clearMemory);
}
