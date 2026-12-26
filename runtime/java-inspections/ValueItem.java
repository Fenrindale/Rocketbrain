/** A value: what is known about it, and the place that holds the same one. near, how: a place that it was made from, and how it compares with that. */
record ValueItem(ValuePlace place, ValueFact fact, ValuePlace near, int how) { ValueItem(ValueFact fact) { this(null, fact, null, 0); } ValueItem(ValuePlace place, ValueFact fact) { this(place, fact, null, 0); } }
