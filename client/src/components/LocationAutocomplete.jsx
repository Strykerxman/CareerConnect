
import React, { useEffect, useRef, useState } from 'react';
import {
    locations,
    normalizeLocation,
    searchLocations,
    isKnownLocation
} from '../data/locations.js';

import '../styles/location-autocomplete.css';

export default function LocationAutocomplete({
    id = 'location',
    value = '',
    onChange,
    onSelect = onChange,
    required = false,
    availableLocations,
    selectedValue = '',
    placeholder = 'Search city, province or country'
}) {
    const inputRef = useRef(null);
    const originalValue = useRef(value);

    const [open, setOpen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(-1);

    const filterMode = Array.isArray(availableLocations);

    const suggestions = filterMode
        ? availableLocations
            .map(label => {
                const known = locations.find(
                    location => location.label === label
                );

                return known || {
                    label,
                    city: label,
                    region: '',
                    country: '',
                    searchText: normalizeLocation(label)
                };
            })
            .filter(location =>
                normalizeLocation(value)
                    .split(' ')
                    .filter(Boolean)
                    .every(word =>
                        location.searchText
                            .split(' ')
                            .some(part => part.startsWith(word))
                    )
            )
            .slice(0, 8)
        : searchLocations(value);

    const selected = filterMode
        ? Boolean(value && value === selectedValue)
        : isKnownLocation(value);

    const expanded =
        open && !selected && suggestions.length > 0;

    const invalid =
        !filterMode &&
        value.trim() !== '' &&
        !selected &&
        value !== originalValue.current;
    const listId = `${id}-suggestions`;

    useEffect(() => {
        inputRef.current?.setCustomValidity(
            invalid ? 'Please select a city from the suggestions.' : ''
        );
    }, [invalid]);

    function selectLocation(location) {
        onSelect(location.label);
        setOpen(false);
        setActiveIndex(-1);
    }

    function handleKeyDown(event) {
        if (event.key === 'Escape') {
            setOpen(false);
            setActiveIndex(-1);
            return;
        }

        if (!suggestions.length || selected) return;

        if (event.key === 'ArrowDown') {
            event.preventDefault();
            setOpen(true);
            setActiveIndex(previous =>
                (previous + 1) % suggestions.length
            );
        }

        if (event.key === 'ArrowUp') {
            event.preventDefault();
            setOpen(true);
            setActiveIndex(previous =>
                previous <= 0
                    ? suggestions.length - 1
                    : previous - 1
            );
        }

        if (
            event.key === 'Enter' &&
            expanded &&
            activeIndex >= 0
        ) {
            event.preventDefault();
            selectLocation(suggestions[activeIndex]);
        }
    }

    return (
        <div className="location-autocomplete">
            <div className="location-input-wrapper">
                <span
                    className="location-pin"
                    aria-hidden="true"
                >
                    <svg
                        width="19"
                        height="19"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                    >
                        <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
                        <circle cx="12" cy="10" r="2.5" />
                    </svg>
                </span>

                <input
                    ref={inputRef}
                    id={id}
                    name="location"
                    role="combobox"
                    value={value}
                    required={required}
                    autoComplete="off"
                    placeholder={placeholder} aria-expanded={expanded}
                    aria-autocomplete="list"
                    aria-controls={expanded ? listId : undefined}
                    aria-activedescendant={
                        expanded && activeIndex >= 0
                            ? `${listId}-${activeIndex}`
                            : undefined
                    }
                    aria-describedby={`${id}-help`}
                    onFocus={() => setOpen(true)}
                    onBlur={() => {
                        setOpen(false);
                        setActiveIndex(-1);
                    }}
                    onKeyDown={handleKeyDown}
                    onChange={event => {
                        onChange(event.target.value);
                        setOpen(true);
                        setActiveIndex(-1);
                    }}
                />

                {value && (
                    <button
                        type="button"
                        className="location-clear"
                        aria-label="Clear location"
                        onClick={() => {
                            onChange('');
                            setActiveIndex(-1);
                            inputRef.current?.focus();
                        }}
                    >
                        ×
                    </button>
                )}
            </div>

            {expanded && (
                <ul
                    id={listId}
                    role="listbox"
                    aria-label="Location suggestions"
                    className="location-suggestions"
                >
                    {suggestions.map((location, index) => (
                        <li
                            key={location.label}
                            id={`${listId}-${index}`}
                            role="option"
                            aria-selected={index === activeIndex}
                            className={
                                index === activeIndex
                                    ? 'location-option active'
                                    : 'location-option'
                            }
                            onMouseDown={event =>
                                event.preventDefault()
                            }
                            onClick={() => selectLocation(location)}
                        >
                            <span className="location-city">
                                {location.city}
                            </span>

                            <span className="location-region">
                                {location.region}, {location.country}
                            </span>
                        </li>
                    ))}
                </ul>
            )}

            {open &&
                value.trim().length >= 2 &&
                !selected &&
                suggestions.length === 0 && (
                    <div
                        className="location-no-results"
                        role="status"
                    >
                        No matching cities found.
                    </div>
                )}

            <span
                id={`${id}-help`}
                className={
                    selected
                        ? 'location-confirmed'
                        : 'field-help'
                }
            >
                {selected
                    ? '✓ Location selected'
                    : 'Select a city from the suggestions.'}
            </span>
        </div>
    );
}
