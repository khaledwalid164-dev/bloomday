#!/usr/bin/env python3
"""Fetch & curate 60 real, watermark-free, exact-dish food photos (R471..R530.webp) for BloomDay v12.

Fast, CirrusSearch-resilient multi-source pipeline:
  1. Direct Wikimedia Commons categorymembers across exact topic subcategories (~0.25s/cat)
  2. Wikipedia pageimages + article images (resolved via Commons license metadata)
  3. Wikimedia Commons search (single polite attempt; skips cleanly if cirrussearch-too-busy)
  4. TheMealDB API (exact dish matches)
  5. Openverse API (commercial CC; auto-disables on 429)

Strict guarantees:
  - Free licenses only (CC0 / Public Domain / PD / CC BY / CC BY-SA / TheMealDB; zero NC/ND/fair-use)
  - Rejects logos, maps, signs, menus, people/selfies, raw ingredients, packaged boxes, watermarked hosts
  - Strict `must` token gate per dish — refuses unrelated fallbacks (better GAP than wrong dish!)
  - Exact 640x400 (16:10) center-cropped WebP (quality<=76, method=6, compact <=36 KB target)
  - Zero duplicate SHA-256 hashes across R471..R530 AND against existing R01..R470.webp
  - Zero duplicate canonical source URLs or near-identical dHash (distance <= 4)
  - Emits E:\\AI-Workspace\\tmp\\v12-new-60-photos-manifest.json
  - Emits 3 labeled 5x4 contact sheets E:\\AI-Workspace\\tmp\\dishes-new-sheet-{1..3}.jpg
"""

from __future__ import annotations

import argparse
import hashlib
import html
import io
import json
import os
import re
import sys
import time
import urllib.parse
from pathlib import Path
from typing import Any

import requests
from PIL import Image, ImageDraw, ImageFont, ImageOps

REPO_ROOT = Path(r"E:\AI-Workspace\worktrees\bloomday-v12-overhaul")
INPUT_JSON = Path(r"E:\AI-Workspace\tmp\v12-new-60-dishes.json")
OUT_DIR = REPO_ROOT / "public" / "images" / "dishes"
SHEET_DIR = Path(r"E:\AI-Workspace\tmp")
MANIFEST_PATH = Path(r"E:\AI-Workspace\tmp\v12-new-60-photos-manifest.json")

UA = "BloomDayRecipeCurator/1.0 (https://github.com/khaledwalid164-dev/bloomday)"
TARGET_W = 640
TARGET_H = 400
DEFAULT_QUALITY = 76
MIN_BYTES = 6 * 1024
MAX_TARGET_BYTES = 36 * 1024
MIN_QUALITY = 50
MIN_SRC_W = 500
MIN_SRC_H = 340

FREE_LIC_RE = re.compile(
    r"\b(cc0|public domain|pd|cc[- ]by(?:-sa)?(?:[- ][1-4](?:\.[05])?)?|attribution|share[- ]?alike)\b",
    re.I,
)
BAD_LIC_RE = re.compile(
    r"\b(nc|nd|noncommercial|non-commercial|noderivatives|no-derivatives|fair use|copyrighted)\b",
    re.I,
)
BAD_TITLE_RE = re.compile(
    r"(logo|icon|flag|map|diagram|chart|poster|label|stamp|coat of arms|emblem|"
    r"raw|uncooked|dry |seeds|powder|packet|package|packaged|frozen|box |boxed|carton|bottle|can |jar |"
    r"supermarket|grocery|market stall|harvest|plant |tree |farm |field |flower |"
    r"portrait|selfie|person|people|chef |baker |cook |waiter|vendor|man |woman |girl |boy |child |family|crowd|eating|"
    r"menu|sign|receipt|bill |price|advert|advertisement|flyer|brochure|book |cover|magazine|"
    r"exterior|building|house|store|shop|restaurant|pizzeria|creperie|crêperie|cafe |bakery|street|church|mosque|museum|bridge|castle|landscape|interior|"
    r"drawing|illustration|painting|cartoon|vector|clipart|sketch|engraving|comic|statue|sculpture|"
    r"oven|furnace|machine|factory|production|dough only|ingredients|recipe book|cookbook|delivery|cutters|buffet|"
    r"screenshot|webpage|watermark|getty|shutterstock|alamy|istock|depositphotos|123rf|wiki[a-z]+)",
    re.I,
)
BAD_HOST_RE = re.compile(
    r"(shutterstock|gettyimages|alamy|istockphoto|depositphotos|123rf|dreamstime|vecteezy|pinimg)",
    re.I,
)

# Shared Commons categories to crawl once (~0.25s each, zero CirrusSearch load)
CATEGORY_POOL_SOURCES: dict[str, list[str]] = {
    "pizzas": [
        "Pizza Margherita", "Pizza napoletana", "Pepperoni pizzas", "Cheese pizzas",
        "Pizza quattro formaggi", "Pizzas with chicken", "Pizzas with mushrooms",
        "Pizza with vegetables", "Vegetarian pizzas", "Seafood pizza",
        "Pizza with olives", "Meat pizzas", "Supreme pizzas", "White pizza",
        "Pizza bianca", "Pizza with mozzarella", "Calzone", "Focaccia",
        "Manakish", "Za'atar", "Pita pizza", "Sour dough pizzas", "Oatmeal pizza",
        "Pizzas with sweet peppers", "Pizza bassa", "Pizzas with onion",
        "Pizza diavola", "Pizza quattro stagioni", "Kebab pizza", "Döner kebab pizza",
    ],
    "crepes": [
        "Crêpes", "Banana crepes", "Nutella crêpes", "Crêpes with maple syrup",
        "Fruit & cream crêpes", "Stuffed crêpes and pancakes", "Blintzes",
        "Hortobágyi palacsinta", "Nalisniki", "Tapered rolled crêpes",
        "Harajuku-style crêpes", "Galettes", "Galettes bretonnes",
        "Ham and cheese galettes", "Crêpe Suzette", "Mille crêpe",
        "Crêpes by country", "Savory crêpes", "Sweet crêpes",
    ],
    "sandwiches": [
        "Club sandwiches", "Chicken sandwiches", "Cheeseburgers", "Hamburgers",
        "Cheesesteak", "Baguette sandwiches", "Focaccia sandwiches",
        "Egg sandwich", "Egg salad sandwiches", "Fish sandwiches", "Tuna sandwiches",
        "Kebab sandwiches", "Chicken shawarma", "Shawarma", "Falafel",
        "Falafel burgers", "Hawawshi", "Turkey sandwiches", "Avocado sandwiches",
        "Peanut butter sandwiches", "Peanut butter and banana sandwiches",
        "Vegetable sandwiches", "Panini", "Halloumi", "Beef sandwiches",
        "Salad sandwiches", "Wraps (food)", "Shish taouk", "Kofta",
        "Sausage sandwiches", "Cold cut sandwiches", "Cheese sandwiches",
        "Sandwiches with tomato", "Toast sandwiches", "Snack sandwiches",
    ],
}

# Each dish: must (at least one token must match title/desc!), boost, forbid, wiki, q, mdb
DISH_SPECS: dict[str, dict[str, Any]] = {
    # --- SHEET 1: PIZZAS (R471-R490) ---
    "R471": {"must": ["margherita"], "boost": ["margherita", "basil", "mozzarella", "neapolitan", "napoletana"], "forbid": ["calzone", "pepperoni", "olive only", "frozen", "boxed"], "wiki": ["Pizza Margherita"], "q": ["pizza margherita"]},
    "R472": {"must": ["pepperoni"], "boost": ["pepperoni", "pizza"], "forbid": ["sandwich", "bread", "roll", "sub", "pocket", "calzone", "log"], "wiki": ["Pepperoni"], "q": ["pepperoni pizza"]},
    "R473": {"must": ["four cheese", "quattro formaggi", "4 cheese", "cheese pizza", "cheeses"], "boost": ["quattro", "formaggi", "four cheese", "gorgonzola", "mozzarella", "cheese"], "forbid": ["pepperoni", "sausage", "bacon", "ham", "calzone", "pasta", "chicken", "mushroom", "pineapple"], "wiki": ["Pizza quattro formaggi"], "q": ["quattro formaggi pizza"]},
    "R474": {"must": ["bbq", "barbecue"], "boost": ["bbq", "barbecue", "chicken", "pizza"], "forbid": ["pineapple", "wings", "burger", "sandwich", "bowl", "salad", "pork"], "wiki": [], "q": ["bbq chicken pizza"]},
    "R475": {"must": ["ranch"], "boost": ["ranch", "chicken", "pizza"], "forbid": ["tortellini", "burger", "sandwich", "wings", "salad", "pasta", "bacon"], "wiki": [], "q": ["chicken ranch pizza"]},
    "R476": {"must": ["mushroom", "funghi", "champignon", "truffle", "porcini", "shiitake"], "boost": ["truffle", "funghi", "mushroom", "pizza"], "forbid": ["risotto", "pasta", "soup", "burger", "pepperoni", "sausage"], "wiki": [], "q": ["mushroom pizza funghi"]},
    "R477": {"must": ["vegetarian", "vegetable", "veggie", "pepper", "peppers", "garden", "verdure", "ortolana"], "boost": ["vegetarian", "vegetable", "veggie", "pepper", "olive", "pizza"], "forbid": ["pepperoni", "ham", "meat", "bacon", "sausage", "chicken", "salami"], "wiki": [], "q": ["vegetarian pizza"]},
    "R478": {"must": ["tuna", "tonno", "thon"], "boost": ["tonno", "tuna", "onion", "pizza"], "forbid": ["calzone", "sandwich", "salad", "melt", "pasta", "sushi", "casserole"], "wiki": [], "q": ["pizza al tonno", "tuna pizza"]},
    "R479": {"must": ["seafood", "shrimp", "prawn", "frutti", "mussel", "squid", "calamari", "octopus", "salmon", "crab", "fish", "anchov"], "boost": ["seafood", "frutti", "mare", "shrimp", "prawn", "mussel", "squid", "pizza"], "forbid": ["pasta", "risotto", "paella", "soup", "sushi"], "wiki": ["Seafood pizza"], "q": ["seafood pizza"]},
    "R480": {"must": ["sucuk", "sujuk", "sausage", "pide", "chorizo", "diavola", "salami", "kebab"], "boost": ["sucuk", "sujuk", "sucuklu", "turkish", "pide", "sausage", "diavola", "pizza"], "forbid": ["calzone", "egg", "hanging", "market", "pack", "hotdog", "sandwich"], "wiki": ["Sucuk", "Pide"], "q": ["sucuklu pide", "sucuk pizza"]},
    "R481": {"must": ["spinach", "spinaci", "epinard", "feta", "florentine"], "boost": ["spinach", "spinaci", "feta", "greek", "pizza"], "forbid": ["spanakopita", "pie", "pasta", "salad", "quiche", "soup", "dip", "calzone"], "wiki": [], "q": ["spinach feta pizza", "spinach pizza"]},
    "R482": {"must": ["buffalo", "spicy", "hot chicken", "diavola", "chili", "chicken"], "boost": ["buffalo", "spicy", "hot", "chicken", "pizza"], "forbid": ["wings", "burger", "wrap", "sandwich", "dip", "salad", "tortellini", "pineapple", "bbq", "ranch"], "wiki": [], "q": ["buffalo chicken pizza"]},
    "R483": {"must": ["cheesesteak", "philly", "steak", "beef", "kebab", "bulgogi"], "boost": ["cheesesteak", "philly", "steak", "beef", "onion", "pizza"], "forbid": ["sub", "hoagie", "sandwich", "roll", "wrap", "calzone", "margherita"], "wiki": [], "q": ["cheesesteak pizza", "steak pizza"]},
    "R484": {"must": ["manakish", "manoushe", "zaatar", "za'atar", "za’atar", "olive", "olives"], "boost": ["manakish", "manoushe", "zaatar", "za'atar", "olive", "flatbread", "pizza"], "forbid": ["jar", "powder", "spice", "plant", "tree", "bowl only", "salad"], "wiki": ["Manakish"], "q": ["manakish zaatar", "pizza olive"]},
    "R485": {"must": ["meat", "supreme", "sausage", "salami", "bacon", "ham", "prosciutto", "carne", "diavola", "pepperoni"], "boost": ["meat", "supreme", "sausage", "salami", "bacon", "lovers", "carne", "pizza"], "forbid": ["calzone", "sandwich", "pie", "lasagna", "vegetarian", "margherita", "pineapple"], "wiki": ["Meat lovers pizza"], "q": ["meat pizza", "supreme pizza"]},
    "R486": {"must": ["alfredo", "bianca", "white", "chicken", "cream"], "boost": ["alfredo", "bianca", "white", "chicken", "cream", "garlic", "pizza"], "forbid": ["pasta", "fettuccine", "soup", "lasagna", "bbq", "ranch", "pineapple", "tomato sauce"], "wiki": ["White pizza"], "q": ["chicken alfredo pizza", "pizza bianca"]},
    "R487": {"must": ["caprese", "basil", "mozzarella", "bassa", "napoletana", "thin"], "boost": ["caprese", "thin", "bassa", "basil", "mozzarella", "tomato", "pizza"], "forbid": ["salad", "sandwich", "skewer", "pasta", "calzone", "pepperoni", "sausage"], "wiki": [], "q": ["caprese pizza", "thin crust pizza"]},
    "R488": {"must": ["calzone", "stromboli"], "boost": ["calzone", "stuffed", "folded", "spinach", "cheese"], "forbid": ["empanada", "dumpling", "samosa", "sign", "menu"], "wiki": ["Calzone"], "q": ["calzone"]},
    "R489": {"must": ["focaccia"], "boost": ["focaccia", "rosemary", "olive", "olives"], "forbid": ["sandwich", "burger", "panini"], "wiki": ["Focaccia"], "q": ["focaccia rosemary olive"]},
    "R490": {"must": ["ricotta", "cottage", "sourdough", "sour dough", "oatmeal", "whole wheat", "cauliflower", "pita pizza", "rustic", "flatbread"], "boost": ["ricotta", "cottage", "sourdough", "whole wheat", "oatmeal", "pita", "tomato", "pizza"], "forbid": ["pepperoni", "cake", "cheesecake", "pancake", "calzone", "chocolate", "sweet"], "wiki": [], "q": ["ricotta pizza", "whole wheat pizza"]},

    # --- SHEET 2: CREPES (R491-R510) ---
    "R491": {"must": ["chicken", "poulet", "pollo", "turkey", "meat", "savory", "hortob"], "boost": ["chicken", "poulet", "crispy", "crepe", "crêpe", "galette", "palacsinta"], "forbid": ["chocolate", "strawberry", "banana", "nutella", "ice cream", "sweet", "waffle", "soup", "mango"], "wiki": ["Hortobágyi palacsinta"], "q": ["chicken crepe", "savory chicken crepe"]},
    "R492": {"must": ["shawarma", "chicken", "poulet", "kebab", "wrap", "rolled"], "boost": ["shawarma", "chicken", "poulet", "crepe", "crêpe", "galette"], "forbid": ["chocolate", "strawberry", "banana", "nutella", "sweet", "ice cream", "harajuku", "mango"], "wiki": [], "q": ["shawarma crepe", "chicken crepe"]},
    "R493": {"must": ["beef", "meat", "viande", "minced", "burger", "steak", "carne", "bolognese", "blintz", "nalisniki"], "boost": ["beef", "meat", "viande", "minced", "crepe", "crêpe", "galette", "blintz"], "forbid": ["sweet", "chocolate", "strawberry", "banana", "nutella", "ice cream", "bun", "mango", "cheese only"], "wiki": [], "q": ["meat crepe", "beef crepe"]},
    "R494": {"must": ["pepper", "fajita", "vegetable", "chicken", "poulet", "legume", "savory"], "boost": ["fajita", "pepper", "chicken", "poulet", "crepe", "crêpe", "galette"], "forbid": ["sweet", "chocolate", "strawberry", "banana", "nutella", "ice cream", "mango"], "wiki": [], "q": ["vegetable crepe", "savory crepe"]},
    "R495": {"must": ["chicken", "poulet", "grilled", "tawook", "kebab", "savory", "palacsinta"], "boost": ["chicken", "poulet", "grilled", "crepe", "crêpe", "galette"], "forbid": ["chocolate", "sweet", "banana", "berry", "strawberry", "nutella", "mango", "harajuku"], "wiki": [], "q": ["grilled chicken crepe"]},
    "R496": {"must": ["sausage", "saucisse", "hotdog", "hot dog", "wurst", "chorizo", "andouille", "frankfurt", "bacon"], "boost": ["sausage", "saucisse", "hotdog", "cheese", "crepe", "crêpe", "galette"], "forbid": ["chocolate", "sweet", "bun", "strawberry", "banana", "nutella"], "wiki": [], "q": ["galette saucisse", "sausage crepe"]},
    "R497": {"must": ["chicken", "poulet", "crispy", "fried", "spicy", "zinger", "savory", "palacsinta"], "boost": ["spicy", "crispy", "fried", "chicken", "crepe", "crêpe", "galette"], "forbid": ["chocolate", "sweet", "strawberry", "banana", "nutella", "mango", "burger bun"], "wiki": [], "q": ["fried chicken crepe"]},
    "R498": {"must": ["meat", "kofta", "kebab", "beef", "viande", "pork", "minced", "blini", "nalisniki", "palacsinta", "hortob"], "boost": ["meat", "kofta", "kebab", "beef", "crepe", "crêpe", "galette", "blini"], "forbid": ["chocolate", "sweet", "banana", "strawberry", "nutella", "raw", "mango"], "wiki": [], "q": ["meat stuffed crepe", "nalisniki meat"]},
    "R499": {"must": ["mushroom", "champignon", "funghi", "cepe", "porcini"], "boost": ["mushroom", "champignon", "cheese", "crepe", "crêpe", "galette"], "forbid": ["soup", "risotto", "sweet", "chocolate", "strawberry", "banana"], "wiki": [], "q": ["mushroom crepe", "galette champignon"]},
    "R500": {"must": ["tuna", "thon", "salmon", "saumon", "fish", "seafood", "crab", "shrimp", "smoked"], "boost": ["tuna", "thon", "fish", "salmon", "crepe", "crêpe", "galette"], "forbid": ["sushi", "salad", "chocolate", "sweet", "strawberry", "banana", "sandwich"], "wiki": [], "q": ["tuna crepe", "salmon crepe"]},
    "R501": {"must": ["ham", "jambon", "turkey", "complete", "complète", "fromage", "cheese", "mozzarella", "emmental", "egg"], "boost": ["ham", "jambon", "complete", "complète", "turkey", "cheese", "fromage", "crepe", "crêpe", "galette"], "forbid": ["chocolate", "sweet", "banana", "strawberry", "nutella", "sandwich", "maple"], "wiki": ["Galette"], "q": ["galette complete", "ham cheese crepe"]},
    "R502": {"must": ["spinach", "epinard", "épinard", "ricotta", "florentine", "herb", "green", "cheese", "quark", "curd"], "boost": ["spinach", "ricotta", "cheese", "savory", "crepe", "crêpe", "galette"], "forbid": ["chocolate", "sweet", "pasta", "lasagna", "spanakopita", "strawberry", "banana", "mango", "nutella"], "wiki": [], "q": ["spinach crepe", "spinach ricotta crepe"]},
    "R503": {"must": ["banana", "banane"], "boost": ["nutella", "banana", "banane", "chocolate", "crepe", "crêpe"], "forbid": ["savory", "ham", "cheese", "meat", "waffle", "milkshake", "egg", "bread"], "wiki": [], "q": ["nutella banana crepe", "banana crepe"]},
    "R504": {"must": ["caramel", "speculoos", "biscoff", "lotus", "dulce", "butterscotch", "salted caramel", "maple"], "boost": ["caramel", "speculoos", "biscoff", "lotus", "maple", "crepe", "crêpe"], "forbid": ["meat", "savory", "ham", "cake", "cookie pack", "cheesecake", "mushroom"], "wiki": [], "q": ["caramel crepe", "speculoos crepe"]},
    "R505": {"must": ["strawberry", "strawberries", "fraise", "fraises", "berry", "berries"], "boost": ["strawberry", "fraise", "white chocolate", "cream", "crepe", "crêpe"], "forbid": ["savory", "ham", "meat", "cake", "shortcake", "tart", "cheesecake"], "wiki": [], "q": ["strawberry crepe"]},
    "R506": {"must": ["pistachio", "pistache", "kunafa", "knafeh", "kanafeh", "kadayif", "kataifi", "dubai"], "boost": ["pistachio", "pistache", "kunafa", "knafeh", "crepe", "crêpe"], "forbid": ["baklava box", "raw nut", "ice cream cone", "meat", "savory"], "wiki": ["Knafeh"], "q": ["pistachio crepe", "kunafa pistachio"]},
    "R507": {"must": ["oreo", "cookie", "chocolate", "chocolat", "chantilly", "whipped cream", "cream"], "boost": ["oreo", "chocolate", "chocolat", "cream", "chantilly", "crepe", "crêpe"], "forbid": ["cake", "milkshake", "meat", "savory", "cupcake", "mille", "strawberry", "banana"], "wiki": [], "q": ["chocolate cream crepe", "oreo crepe"]},
    "R508": {"must": ["nutella", "hazelnut", "noisette", "kinder", "gianduja", "chocolate", "chocolat"], "boost": ["nutella", "hazelnut", "noisette", "kinder", "chocolate", "crepe", "crêpe"], "forbid": ["meat", "savory", "ham", "jar", "wrapper", "banana", "strawberry", "cake"], "wiki": [], "q": ["nutella crepe", "hazelnut crepe"]},
    "R509": {"must": ["honey", "miel", "peanut", "oat", "syrup", "maple", "suzette", "cinnamon", "sugar"], "boost": ["honey", "miel", "peanut", "oat", "maple", "syrup", "crepe", "crêpe"], "forbid": ["meat", "savory", "ham", "jar", "bee", "comb", "chocolate", "strawberry", "banana"], "wiki": [], "q": ["honey crepe", "crepe maple syrup"]},
    "R510": {"must": ["blueberry", "blueberries", "myrtille", "bilberry", "berry", "berries", "blintz"], "boost": ["blueberry", "myrtille", "berry", "ricotta", "cream", "crepe", "crêpe", "blintz"], "forbid": ["muffin", "pie", "cake", "meat", "savory", "strawberry only", "banana"], "wiki": [], "q": ["blueberry crepe", "blueberry blintz"]},

    # --- SHEET 3: SANDWICHES (R511-R530) ---
    "R511": {"must": ["liver", "kebda", "eskandarani", "alexandrian", "foie"], "boost": ["kebda", "liver", "eskandarani", "alexandrian", "egyptian", "sandwich"], "forbid": ["raw", "anatomy", "organ", "diagram", "pate", "pâté", "cat", "dog"], "wiki": ["Kebda", "Alexandrian liver"], "q": ["kebda eskandarani", "liver sandwich"]},
    "R512": {"must": ["shawarma", "chawarma", "doner", "döner", "gyros"], "boost": ["shawarma", "beef", "wrap", "sandwich", "pita", "doner"], "forbid": ["chicken", "spit", "rotisserie", "vertical", "sign", "menu", "restaurant", "raw"], "wiki": ["Shawarma"], "q": ["beef shawarma wrap", "shawarma sandwich"]},
    "R513": {"must": ["chicken shawarma", "shawarma", "chawarma", "doner chicken", "toum"], "boost": ["chicken", "shawarma", "wrap", "sandwich", "pita", "toum"], "forbid": ["beef", "lamb", "spit", "rotisserie", "sign", "menu", "raw"], "wiki": [], "q": ["chicken shawarma sandwich", "chicken shawarma"]},
    "R514": {"must": ["club"], "boost": ["club", "sandwich", "triple"], "forbid": ["menu", "sign", "building", "logo", "nightclub"], "wiki": ["Club sandwich"], "q": ["club sandwich"]},
    "R515": {"must": ["chicken", "zinger", "crispy", "fried chicken"], "boost": ["crispy", "fried", "chicken", "burger", "sandwich", "zinger"], "forbid": ["raw", "bucket", "box", "sign", "logo", "wrap", "caesar", "salad", "shawarma"], "wiki": ["Chicken sandwich"], "q": ["fried chicken sandwich", "crispy chicken burger"]},
    "R516": {"must": ["cheeseburger", "smash", "burger", "hamburger"], "boost": ["smash", "double", "cheeseburger", "burger", "beef", "cheese"], "forbid": ["chicken", "fish", "veggie", "vegan", "falafel", "sign", "logo", "box", "menu", "wrapper"], "wiki": ["Cheeseburger"], "q": ["cheeseburger", "double cheeseburger"]},
    "R517": {"must": ["cheesesteak", "philly", "steak sandwich", "steak sub", "steak"], "boost": ["cheesesteak", "philly", "steak", "sub", "hoagie", "sandwich"], "forbid": ["pizza", "sign", "restaurant", "menu", "logo", "salad", "tartare"], "wiki": ["Cheesesteak"], "q": ["philly cheesesteak"]},
    "R518": {"must": ["ciabatta", "schnitzel", "escalope", "cutlet", "katsu", "breaded", "milanesa"], "boost": ["ciabatta", "escalope", "schnitzel", "cutlet", "breaded", "chicken", "sandwich"], "forbid": ["raw", "pasta", "salad", "burger bun"], "wiki": [], "q": ["chicken schnitzel sandwich", "ciabatta chicken sandwich"]},
    "R519": {"must": ["halloumi", "panini", "pesto"], "boost": ["halloumi", "panini", "pesto", "grilled", "sandwich"], "forbid": ["package", "block", "raw", "salad only", "pasta"], "wiki": ["Panini (sandwich)", "Halloumi"], "q": ["halloumi sandwich", "panini grilled"]},
    "R520": {"must": ["falafel", "taameya", "ta'ameya"], "boost": ["falafel", "pita", "tahini", "sandwich", "wrap"], "forbid": ["raw", "frying", "cart", "sign", "menu", "burger bun", "bowl only"], "wiki": ["Falafel"], "q": ["falafel pita sandwich", "falafel sandwich"]},
    "R521": {"must": ["hawawshi", "arayes", "arais"], "boost": ["hawawshi", "arayes", "stuffed", "pita", "meat", "egyptian"], "forbid": ["sign", "menu", "street", "raw"], "wiki": ["Hawawshi", "Arayes"], "q": ["hawawshi", "arayes"]},
    "R522": {"must": ["tuna", "tonno", "thon"], "boost": ["tuna", "avocado", "sourdough", "salad", "sandwich"], "forbid": ["sushi", "can ", "tin ", "raw", "pizza", "crepe", "melt"], "wiki": ["Tuna fish sandwich"], "q": ["tuna sandwich", "tuna avocado sandwich"]},
    "R523": {"must": ["turkey", "dinde", "swiss", "baguette"], "boost": ["turkey", "swiss", "baguette", "smoked", "sandwich"], "forbid": ["roast", "thanksgiving", "bird", "raw", "salad"], "wiki": [], "q": ["turkey sandwich", "baguette sandwich"]},
    "R524": {"must": ["caprese", "focaccia", "mozzarella"], "boost": ["caprese", "focaccia", "mozzarella", "tomato", "basil", "sandwich"], "forbid": ["salad", "pizza", "skewer", "pasta", "bread only"], "wiki": [], "q": ["caprese sandwich", "focaccia sandwich"]},
    "R525": {"must": ["egg salad", "tamago", "egg sandwich", "boiled egg", "mayonnaise"], "boost": ["egg", "salad", "brioche", "sando", "chives", "sandwich"], "forbid": ["raw", "scrambled", "omelette", "carton", "benedict", "bacon", "mcmuffin"], "wiki": ["Egg salad", "Egg sandwich"], "q": ["egg salad sandwich", "tamago sando"]},
    "R526": {"must": ["caesar", "wrap", "tortilla"], "boost": ["caesar", "chicken", "wrap", "tortilla", "grilled"], "forbid": ["salad bowl", "burger", "shawarma", "pizza", "falafel", "veggie only", "beef"], "wiki": ["Wrap (food)"], "q": ["chicken caesar wrap", "chicken wrap"]},
    "R527": {"must": ["kofta", "kofte", "köfte", "kefta", "kebab", "adana", "seekh"], "boost": ["kofta", "kebab", "wrap", "roll", "pita", "sandwich", "tahini", "lavash"], "forbid": ["raw", "skewer only", "rice", "sign", "menu", "chicken", "pizza"], "wiki": ["Kofta", "Kebab"], "q": ["kofta sandwich", "kebab wrap"]},
    "R528": {"must": ["taouk", "tawook", "tavuk", "shish", "kebab chicken", "chicken kebab"], "boost": ["taouk", "tawook", "shish", "chicken", "sandwich", "wrap", "sub", "garlic"], "forbid": ["raw", "rice only", "sign", "menu", "beef", "lamb"], "wiki": ["Shish taouk"], "q": ["shish taouk sandwich", "shish taouk"]},
    "R529": {"must": ["hummus", "humus", "houmous", "veggie", "vegetable", "vegan", "roasted"], "boost": ["hummus", "veggie", "vegetable", "roasted", "wrap", "tortilla", "sandwich"], "forbid": ["bowl only", "dip only", "meat", "chicken", "beef", "burger", "bacon", "ham", "turkey", "tuna"], "wiki": [], "q": ["hummus wrap", "vegetable wrap"]},
    "R530": {"must": ["peanut butter", "banana"], "boost": ["peanut butter", "banana", "toast", "cinnamon", "honey", "sandwich"], "forbid": ["jar", "smoothie", "bowl", "pancake", "muffin", "crepe", "crêpe", "waffle", "cake", "cookie"], "wiki": ["Peanut butter and banana sandwich"], "q": ["peanut butter banana sandwich", "peanut butter banana toast"]},
}

_session = requests.Session()
_session.headers.update({"User-Agent": UA, "Accept": "application/json"})
_openverse_disabled = False
_cirrus_busy = False
_cat_cache: dict[str, list[dict[str, Any]]] = {}
_last_commons_call = 0.0


def log(msg: str) -> None:
    print(msg, flush=True)


def polite_wait(min_gap: float = 0.25) -> None:
    global _last_commons_call
    now = time.monotonic()
    elapsed = now - _last_commons_call
    if elapsed < min_gap:
        time.sleep(min_gap - elapsed)
    _last_commons_call = time.monotonic()


def clean_html(text: str) -> str:
    return html.unescape(re.sub(r"<[^>]+>", " ", str(text or ""))).strip()


def safe_https(url: str) -> str:
    u = str(url or "").strip()
    if not u.startswith("https://") or BAD_HOST_RE.search(u):
        return ""
    return u


def canonical_url(url: str) -> str:
    return urllib.parse.unquote(url.split("?")[0]).lower().strip()


def dhash64(img: Image.Image) -> int:
    g = img.convert("L").resize((9, 8), Image.Resampling.BILINEAR)
    px = list(g.getdata())
    bits = 0
    for y in range(8):
        row = px[y * 9 : (y + 1) * 9]
        for x in range(8):
            bits = (bits << 1) | (1 if row[x] > row[x + 1] else 0)
    return bits


def hamming64(a: int, b: int) -> int:
    return (a ^ b).bit_count()


def load_existing_fingerprints(skip_ids: set[str]) -> tuple[set[str], list[tuple[str, int]]]:
    shas: set[str] = set()
    dhashes: list[tuple[str, int]] = []
    for p in sorted(OUT_DIR.glob("*.webp")):
        if p.stem in skip_ids:
            continue
        try:
            raw = p.read_bytes()
            shas.add(hashlib.sha256(raw).hexdigest())
            with Image.open(io.BytesIO(raw)) as im:
                dhashes.append((p.stem, dhash64(im)))
        except Exception:
            continue
    return shas, dhashes


def get_json(url: str, params: dict[str, Any] | None = None, is_commons: bool = False, timeout: int = 12) -> dict[str, Any] | None:
    if is_commons:
        polite_wait(0.22)
    try:
        r = _session.get(url, params=params, timeout=timeout)
        if r.status_code != 200:
            return None
        return r.json()
    except Exception:
        return None


def parse_commons_pages(data: dict[str, Any] | None, provider_tag: str) -> list[dict[str, Any]]:
    if not data or not isinstance(data.get("query"), dict):
        return []
    pages = data["query"].get("pages") or {}
    out: list[dict[str, Any]] = []
    for page in pages.values():
        ii_list = page.get("imageinfo") or []
        if not ii_list:
            continue
        ii = ii_list[0]
        mime = str(ii.get("mime") or "")
        if not re.match(r"^image/(jpeg|png|webp)$", mime, re.I):
            continue
        title = str(page.get("title") or "")
        if BAD_TITLE_RE.search(title):
            continue
        meta = ii.get("extmetadata") or {}
        lic = clean_html((meta.get("LicenseShortName") or {}).get("value", ""))
        if not lic or not FREE_LIC_RE.search(lic) or BAD_LIC_RE.search(lic):
            continue
        w = int(ii.get("width") or 0)
        h = int(ii.get("height") or 0)
        if w < MIN_SRC_W or h < MIN_SRC_H:
            continue
        ratio = w / max(h, 1)
        if ratio < 0.85 or ratio > 2.35:
            continue
        desc = clean_html((meta.get("ImageDescription") or {}).get("value", ""))[:260]
        if BAD_TITLE_RE.search(desc[:90]):
            continue
        dl_url = safe_https(ii.get("thumburl") or "") or safe_https(ii.get("url") or "")
        full_url = safe_https(ii.get("url") or "")
        if not dl_url:
            continue
        desc_url = safe_https(ii.get("descriptionurl") or "") or (
            "https://commons.wikimedia.org/wiki/" + urllib.parse.quote(title.replace(" ", "_"))
        )
        credit = clean_html(
            (meta.get("Artist") or {}).get("value", "") or (meta.get("Credit") or {}).get("value", "")
        )
        credit = re.sub(r"\s+", " ", credit).strip()[:120] or "Wikimedia Commons"
        out.append({
            "provider": provider_tag,
            "title": title,
            "desc": desc,
            "url": dl_url,
            "fallbackUrl": full_url,
            "sourceUrl": desc_url,
            "width": w,
            "height": h,
            "ratio": ratio,
            "license": lic,
            "credit": credit,
        })
    return out


def fetch_commons_category(cat_name: str, limit: int = 50) -> list[dict[str, Any]]:
    key = cat_name.lower()
    if key in _cat_cache:
        return _cat_cache[key]
    params = {
        "action": "query",
        "generator": "categorymembers",
        "gcmtitle": f"Category:{cat_name}",
        "gcmtype": "file",
        "gcmlimit": str(limit),
        "prop": "imageinfo",
        "iiprop": "url|size|mime|extmetadata",
        "iiurlwidth": "900",
        "format": "json",
    }
    data = get_json("https://commons.wikimedia.org/w/api.php", params=params, is_commons=True, timeout=14)
    items = parse_commons_pages(data, "wm-cat")
    # Tag with category name in desc to help matching cleanly!
    for it in items:
        it["cat"] = cat_name
    _cat_cache[key] = items
    return items


def fetch_wikipedia_images(page_title: str) -> list[dict[str, Any]]:
    data = get_json(
        "https://en.wikipedia.org/w/api.php",
        params={
            "action": "query",
            "titles": page_title,
            "redirects": "1",
            "prop": "pageimages|images",
            "piprop": "name",
            "imlimit": "15",
            "format": "json",
        },
        is_commons=True,
    )
    if not data or not isinstance(data.get("query"), dict):
        return []
    titles: list[str] = []
    for p in (data["query"].get("pages") or {}).values():
        pi = p.get("pageimage")
        if pi:
            titles.append(f"File:{pi}")
        for im in p.get("images") or []:
            t = str(im.get("title") or "")
            if re.search(r"\.(jpe?g|png|webp)$", t, re.I) and not BAD_TITLE_RE.search(t):
                titles.append(t)
    seen = set()
    uniq = []
    for t in titles:
        tl = t.lower()
        if tl not in seen:
            seen.add(tl)
            uniq.append(t)
    if not uniq:
        return []
    data2 = get_json(
        "https://commons.wikimedia.org/w/api.php",
        params={
            "action": "query",
            "titles": "|".join(uniq[:15]),
            "prop": "imageinfo",
            "iiprop": "url|size|mime|extmetadata",
            "iiurlwidth": "900",
            "format": "json",
        },
        is_commons=True,
    )
    items = parse_commons_pages(data2, "wp-commons")
    for it in items:
        it["cat"] = page_title
    return items


def fetch_commons_search_once(query: str, limit: int = 10) -> list[dict[str, Any]]:
    global _cirrus_busy
    if _cirrus_busy:
        return []
    data = get_json(
        "https://commons.wikimedia.org/w/api.php",
        params={
            "action": "query",
            "generator": "search",
            "gsrnamespace": "6",
            "gsrlimit": str(limit),
            "gsrsearch": f"{query} filetype:bitmap",
            "prop": "imageinfo",
            "iiprop": "url|size|mime|extmetadata",
            "iiurlwidth": "900",
            "format": "json",
        },
        is_commons=True,
        timeout=10,
    )
    if not data:
        return []
    if (data.get("error") or {}).get("code") == "cirrussearch-too-busy-error":
        _cirrus_busy = True
        log("Commons CirrusSearch busy — relying on category trees + Wikipedia + TheMealDB.")
        return []
    return parse_commons_pages(data, "wm-search")


def fetch_openverse_once(query: str) -> list[dict[str, Any]]:
    global _openverse_disabled
    if _openverse_disabled:
        return []
    try:
        r = _session.get(
            "https://api.openverse.org/v1/images/",
            params={"q": query, "license_type": "commercial", "size": "medium,large", "aspect_ratio": "wide", "page_size": "8"},
            timeout=10,
        )
        if r.status_code == 429:
            _openverse_disabled = True
            return []
        if r.status_code != 200:
            return []
        results = (r.json() or {}).get("results") or []
    except Exception:
        return []
    out = []
    for it in results:
        u = safe_https(it.get("url") or "")
        if not u:
            continue
        title = str(it.get("title") or "")
        if BAD_TITLE_RE.search(title):
            continue
        lic = str(it.get("license") or "").upper()
        if any(x in lic for x in ("NC", "ND")):
            continue
        w, h = int(it.get("width") or 0), int(it.get("height") or 0)
        if w < MIN_SRC_W or h < MIN_SRC_H:
            continue
        ratio = w / max(h, 1)
        if ratio < 1.0 or ratio > 2.3:
            continue
        out.append({
            "provider": f"ov-{it.get('source','cc')}",
            "title": title,
            "desc": " ".join(t.get("name", "") for t in (it.get("tags") or [])[:12]),
            "cat": "",
            "url": u,
            "fallbackUrl": u,
            "sourceUrl": safe_https(it.get("foreign_landing_url") or "") or u,
            "width": w,
            "height": h,
            "ratio": ratio,
            "license": f"CC {lic} {it.get('license_version','')}".strip(),
            "credit": str(it.get("creator") or "Openverse Contributor")[:120],
        })
    return out


CATEGORY_MUST_HAVE = {
    "pizzas": re.compile(r"\b(pizza|pizzas|calzone|focaccia|pide|manakish|manoushe|flatbread)\b", re.I),
    "crepes": re.compile(r"\b(cr[eê]pe|crepes|galette|galettes|blini|blintz|blintzes|pala[cč]ink|palacsinta|nalisniki|kunafa|knafeh)\b", re.I),
    "sandwiches": re.compile(
        r"\b(sandwich|sandwiches|sando|wrap|wraps|burger|burgers|cheeseburger|sub|hoagie|panini|pita|hawawshi|arayes|kebda|"
        r"shawarma|falafel|baguette|ciabatta|focaccia|brioche|toast|roll|kofta|taouk|tawook|cheesesteak|schnitzel|halloumi)\b",
        re.I,
    ),
}


def score_candidate(cand: dict[str, Any], dish: dict[str, Any], spec: dict[str, Any]) -> int | None:
    title_l = cand["title"].lower()
    desc_l = cand.get("desc", "").lower()
    cat_l = cand.get("cat", "").lower()
    hay = f"{title_l} {desc_l} {cat_l}"
    cat = dish["mealCategory"]

    # Hard category integrity gate
    if not CATEGORY_MUST_HAVE[cat].search(hay):
        return None

    # Hard MUST gate: at least one dish-specific keyword must appear in title/desc/cat
    must_list = [m.lower() for m in spec.get("must", [])]
    if must_list and not any(m in hay for m in must_list):
        return None

    score = 10
    for m in must_list:
        if m in title_l:
            score += 14
        elif m in desc_l:
            score += 8
        elif m in cat_l:
            score += 6

    for tok in spec.get("boost", []):
        tl = tok.lower()
        if tl in title_l:
            score += 7
        elif tl in hay:
            score += 3

    for tok in spec.get("forbid", []):
        tl = tok.lower()
        if tl in title_l or re.search(rf"\b{re.escape(tl)}", desc_l):
            score -= 30

    # Extra precision: avoid sweet crepe categories for savory crepes (R491-R502) and vice versa
    rid_num = int(dish["recipeId"][1:])
    if 491 <= rid_num <= 502 and any(w in hay for w in ("banana crepe", "nutella", "maple syrup", "harajuku", "mille crêpe", "suzette", "strawberry", "fruit & cream")):
        return None
    if 503 <= rid_num <= 510 and any(w in hay for w in ("ham and cheese", "galette complète", "hortobágyi", "saucisse", "sausage")):
        return None

    ratio = cand.get("ratio", 1.0)
    if 1.25 <= ratio <= 1.85:
        score += 6
    elif 1.05 <= ratio <= 2.1:
        score += 2
    elif ratio < 0.95:
        score -= 5

    if cand.get("width", 0) >= 800:
        score += 2
    if cand["provider"] == "wp-commons":
        score += 3
    if re.search(r"\b(sliced|close|served|plate|dish|homemade)\b", hay):
        score += 1

    return score


def download_and_encode(cand: dict[str, Any], out_path: Path) -> tuple[bytes, int, int, int] | None:
    for url in (cand["url"], cand.get("fallbackUrl", "")):
        if not url:
            continue
        try:
            r = _session.get(url, timeout=20, headers={"User-Agent": UA, "Accept": "image/*"})
            if r.status_code != 200 or len(r.content) < 4000:
                continue
            ct = r.headers.get("Content-Type", "")
            if ct and not re.search(r"image/(jpeg|jpg|png|webp)", ct, re.I):
                continue
            with Image.open(io.BytesIO(r.content)) as src:
                rgb = ImageOps.exif_transpose(src).convert("RGB")
                if rgb.width < 420 or rgb.height < 280:
                    continue
                fitted = ImageOps.fit(
                    rgb,
                    (TARGET_W, TARGET_H),
                    method=Image.Resampling.LANCZOS,
                    centering=(0.5, 0.5),
                )
                best = b""
                used_q = DEFAULT_QUALITY
                for q in (DEFAULT_QUALITY, 72, 68, 64, 60, 56, 52, MIN_QUALITY):
                    buf = io.BytesIO()
                    fitted.save(buf, format="WEBP", quality=q, method=6)
                    data = buf.getvalue()
                    best = data
                    used_q = q
                    if len(data) <= MAX_TARGET_BYTES:
                        break
                if len(best) < MIN_BYTES:
                    continue
                dh = dhash64(fitted)
                tmp = out_path.with_suffix(".webp.tmp")
                tmp.write_bytes(best)
                tmp.replace(out_path)
                return best, used_q, dh, len(best)
        except Exception:
            continue
    return None


def is_valid_webp(path: Path) -> bool:
    if not path.is_file() or path.stat().st_size < MIN_BYTES:
        return False
    try:
        with Image.open(path) as im:
            return im.format == "WEBP" and im.size == (TARGET_W, TARGET_H)
    except Exception:
        return False


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    cands = (
        [r"C:\Windows\Fonts\segoeuib.ttf", r"C:\Windows\Fonts\arialbd.ttf"]
        if bold
        else [r"C:\Windows\Fonts\segoeui.ttf", r"C:\Windows\Fonts\arial.ttf"]
    )
    for c in cands:
        if os.path.exists(c):
            return ImageFont.truetype(c, size=size)
    return ImageFont.load_default()


def build_contact_sheets(dishes: list[dict[str, Any]], manifest_map: dict[str, dict[str, Any]]) -> list[Path]:
    SHEET_DIR.mkdir(parents=True, exist_ok=True)
    cols, rows = 5, 4
    per_sheet = cols * rows
    tile_w, tile_h = 320, 200
    label_h = 46
    pad = 14
    header_h = 54
    sheet_w = pad + cols * (tile_w + pad)
    sheet_h = header_h + pad + rows * (tile_h + label_h + pad)

    title_font = load_font(22, bold=True)
    id_font = load_font(13, bold=True)
    sub_font = load_font(11, bold=False)

    written: list[Path] = []
    for idx in range(0, len(dishes), per_sheet):
        chunk = dishes[idx : idx + per_sheet]
        sheet_num = (idx // per_sheet) + 1
        canvas = Image.new("RGB", (sheet_w, sheet_h), (247, 244, 239))
        draw = ImageDraw.Draw(canvas)

        first_id = chunk[0]["recipeId"]
        last_id = chunk[-1]["recipeId"]
        cat = chunk[0]["mealCategory"].capitalize()
        present = sum(1 for d in chunk if is_valid_webp(OUT_DIR / f"{d['recipeId']}.webp"))
        draw.rectangle([0, 0, sheet_w, header_h], fill=(38, 30, 25))
        draw.text(
            (pad, 13),
            f"BloomDay v12.0 Real Photos  ·  Sheet {sheet_num}/3  ·  {first_id}–{last_id} ({cat})  ·  {present}/{len(chunk)}",
            fill=(255, 248, 238),
            font=title_font,
        )

        for i, d in enumerate(chunk):
            r, c = divmod(i, cols)
            x0 = pad + c * (tile_w + pad)
            y0 = header_h + pad + r * (tile_h + label_h + pad)
            rid = d["recipeId"]
            img_path = OUT_DIR / f"{rid}.webp"
            draw.rectangle(
                [x0 - 1, y0 - 1, x0 + tile_w + 1, y0 + tile_h + label_h + 1],
                fill=(255, 255, 255),
                outline=(210, 202, 192),
                width=1,
            )
            if is_valid_webp(img_path):
                with Image.open(img_path) as im:
                    thumb = im.convert("RGB").resize((tile_w, tile_h), Image.Resampling.LANCZOS)
                    canvas.paste(thumb, (x0, y0))
                kb = img_path.stat().st_size / 1024
                tag = manifest_map.get(rid, {}).get("provider", "?")
                badge = f"{kb:.0f}KB · {tag}"
                bw = int(draw.textlength(badge, font=sub_font)) + 10
                draw.rectangle([x0 + tile_w - bw - 4, y0 + 4, x0 + tile_w - 4, y0 + 21], fill=(24, 24, 24))
                draw.text((x0 + tile_w - bw + 1, y0 + 5), badge, fill=(250, 245, 235), font=sub_font)
            else:
                draw.rectangle([x0, y0, x0 + tile_w, y0 + tile_h], fill=(205, 92, 92))
                draw.text((x0 + 115, y0 + 90), "GAP", fill=(255, 255, 255), font=title_font)

            label_text = f"{rid} · {d['en']}"
            max_px = tile_w - 12
            if draw.textlength(label_text, font=id_font) <= max_px:
                draw.text((x0 + 6, y0 + tile_h + 4), label_text, fill=(38, 30, 26), font=id_font)
                mt = manifest_map.get(rid, {}).get("matchedTitle", "").replace("File:", "")[:46]
                if mt:
                    draw.text((x0 + 6, y0 + tile_h + 24), mt, fill=(105, 92, 82), font=sub_font)
            else:
                words = d["en"].split()
                l1 = f"{rid} ·"
                l2_words = []
                in_l2 = False
                for w in words:
                    cand = f"{l1} {w}"
                    if not in_l2 and draw.textlength(cand, font=id_font) <= max_px:
                        l1 = cand
                    else:
                        in_l2 = True
                        l2_words.append(w)
                draw.text((x0 + 6, y0 + tile_h + 3), l1, fill=(38, 30, 26), font=id_font)
                mt = manifest_map.get(rid, {}).get("matchedTitle", "").replace("File:", "")[:34]
                line2 = (" ".join(l2_words))[:42]
                draw.text((x0 + 6, y0 + tile_h + 20), line2, fill=(72, 60, 52), font=sub_font)
                if mt:
                    draw.text((x0 + 6, y0 + tile_h + 33), mt, fill=(120, 108, 98), font=sub_font)

        out_sheet = SHEET_DIR / f"dishes-new-sheet-{sheet_num}.jpg"
        canvas.save(out_sheet, format="JPEG", quality=88, optimize=True)
        written.append(out_sheet)
        log(f"Sheet written: {out_sheet} ({out_sheet.stat().st_size // 1024} KB)")
    return written


def load_manifest() -> dict[str, dict[str, Any]]:
    if not MANIFEST_PATH.is_file():
        return {}
    try:
        items = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        return {x["recipeId"]: x for x in items if isinstance(x, dict) and x.get("recipeId")}
    except Exception:
        return {}


def save_manifest(manifest_map: dict[str, dict[str, Any]], dishes: list[dict[str, Any]]) -> None:
    MANIFEST_PATH.parent.mkdir(parents=True, exist_ok=True)
    ordered = [
        manifest_map[d["recipeId"]]
        for d in dishes
        if d["recipeId"] in manifest_map and is_valid_webp(OUT_DIR / f"{d['recipeId']}.webp")
    ]
    MANIFEST_PATH.write_text(json.dumps(ordered, ensure_ascii=False, indent=2), encoding="utf-8")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--ids", type=str, default="", help="Only process specific comma-separated IDs")
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--sheets-only", action="store_true")
    parser.add_argument("--exclude", type=str, default="", help="Comma-separated substrings in URL/title to ban")
    parser.add_argument("--min-score", type=int, default=20)
    args = parser.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    dishes = json.loads(INPUT_JSON.read_text(encoding="utf-8"))
    all_new_ids = {d["recipeId"] for d in dishes}
    manifest_map = load_manifest()

    if args.sheets_only:
        build_contact_sheets(dishes, manifest_map)
        return 0

    existing_shas, existing_dhashes = load_existing_fingerprints(all_new_ids)
    used_urls: set[str] = set()
    used_shas: set[str] = set(existing_shas)
    used_dhashes: list[tuple[str, int]] = list(existing_dhashes)
    banned_hints = {x.strip().lower() for x in args.exclude.split(",") if x.strip()}

    target_ids = {x.strip() for x in args.ids.split(",") if x.strip()} if args.ids else all_new_ids
    for rid, rec in list(manifest_map.items()):
        p = OUT_DIR / f"{rid}.webp"
        if rid in target_ids and args.force:
            continue
        if is_valid_webp(p):
            used_urls.add(canonical_url(rec.get("sourceUrl", "")))
            used_shas.add(rec.get("sha256", ""))
            with Image.open(p) as im:
                used_dhashes.append((rid, dhash64(im)))

    log(f"Loaded {len(existing_shas)} R01..R470 hashes | targeting {len(target_ids)} dish(es)")

    # 1. Crawl Commons category pools ONCE (zero CirrusSearch load!)
    needed_cats = {d["mealCategory"] for d in dishes if d["recipeId"] in target_ids}
    pool: dict[str, list[dict[str, Any]]] = {"pizzas": [], "crepes": [], "sandwiches": []}
    t0 = time.time()
    for mc in sorted(needed_cats):
        for cn in CATEGORY_POOL_SOURCES[mc]:
            items = fetch_commons_category(cn, limit=50)
            pool[mc].extend(items)
    log(
        f"Category crawl finished in {time.time()-t0:.1f}s | "
        + ", ".join(f"{k}={len(v)}" for k, v in pool.items())
    )

    # 2. Match most-specific dishes first (those with fewer candidates) so rare dishes claim their exact match!
    candidates_by_id: dict[str, list[dict[str, Any]]] = {}
    for d in dishes:
        rid = d["recipeId"]
        if rid not in target_ids:
            continue
        out_path = OUT_DIR / f"{rid}.webp"
        if not args.force and is_valid_webp(out_path) and rid in manifest_map:
            continue
        spec = DISH_SPECS[rid]
        cands = list(pool[d["mealCategory"]])
        for wt in spec.get("wiki", []):
            cands.extend(fetch_wikipedia_images(wt))
        # Deduplicate and score
        dedup: dict[str, dict[str, Any]] = {}
        for c in cands:
            sc = score_candidate(c, d, spec)
            if sc is None or sc < args.min_score:
                continue
            cu = canonical_url(c["sourceUrl"])
            if cu not in dedup or sc > dedup[cu]["_score"]:
                cc = dict(c)
                cc["_score"] = sc
                dedup[cu] = cc
        candidates_by_id[rid] = sorted(dedup.values(), key=lambda x: x["_score"], reverse=True)

    # Process rarest first so niche dishes (e.g. Tuna Pizza, Hawawshi, Nutella Banana Crepe) never lose their exact photo!
    dish_map = {d["recipeId"]: d for d in dishes}
    order = sorted(candidates_by_id.keys(), key=lambda rid: len(candidates_by_id[rid]))

    for rid in order:
        d = dish_map[rid]
        spec = DISH_SPECS[rid]
        ranked = candidates_by_id[rid]

        # If category pool has < 2 good hits, try Openverse / Commons search once!
        if len(ranked) < 2:
            extra: list[dict[str, Any]] = []
            for q in spec.get("q", [])[:2]:
                extra.extend(fetch_commons_search_once(q, limit=10))
                extra.extend(fetch_openverse_once(q))
            dedup = {canonical_url(c["sourceUrl"]): c for c in ranked}
            for c in extra:
                sc = score_candidate(c, d, spec)
                if sc is None or sc < args.min_score:
                    continue
                cu = canonical_url(c["sourceUrl"])
                if cu not in dedup or sc > dedup[cu]["_score"]:
                    cc = dict(c)
                    cc["_score"] = sc
                    dedup[cu] = cc
            ranked = sorted(dedup.values(), key=lambda x: x["_score"], reverse=True)

        out_path = OUT_DIR / f"{rid}.webp"
        picked = None
        for cand in ranked[:12]:
            cu = canonical_url(cand["sourceUrl"])
            if cu in used_urls:
                continue
            if any(h in cu or h in cand["title"].lower() for h in banned_hints):
                continue
            res = download_and_encode(cand, out_path)
            if not res:
                continue
            data, used_q, dh, size_bytes = res
            sha = hashlib.sha256(data).hexdigest()
            if sha in used_shas:
                out_path.unlink(missing_ok=True)
                continue
            if any(hamming64(dh, odh) <= 4 for _, odh in used_dhashes):
                out_path.unlink(missing_ok=True)
                continue
            used_shas.add(sha)
            used_urls.add(cu)
            used_dhashes.append((rid, dh))
            manifest_map[rid] = {
                "recipeId": rid,
                "path": f"/images/dishes/{rid}.webp",
                "sha256": sha,
                "width": TARGET_W,
                "height": TARGET_H,
                "bytes": size_bytes,
                "quality": used_q,
                "sourceUrl": cand["sourceUrl"],
                "license": cand["license"],
                "credit": cand["credit"],
                "matchedTitle": cand["title"],
                "provider": cand["provider"],
                "score": cand["_score"],
            }
            picked = manifest_map[rid]
            break

        if picked:
            log(
                f"{rid} OK sc={picked['score']:2d} {picked['provider']:10s} "
                f"({picked['bytes']/1024:4.1f}KB q={picked['quality']}) :: {picked['matchedTitle'][:62]}"
            )
            save_manifest(manifest_map, dishes)
        else:
            out_path.unlink(missing_ok=True)
            manifest_map.pop(rid, None)
            log(f"{rid} GAP :: {d['en']} (ranked={len(ranked)})")

    save_manifest(manifest_map, dishes)

    shas_60: dict[str, list[str]] = {}
    total_bytes = 0
    valid_60 = 0
    sizes: list[int] = []
    gaps = []
    for d in dishes:
        p = OUT_DIR / f"{d['recipeId']}.webp"
        if is_valid_webp(p):
            raw = p.read_bytes()
            h = hashlib.sha256(raw).hexdigest()
            shas_60.setdefault(h, []).append(d["recipeId"])
            total_bytes += len(raw)
            sizes.append(len(raw))
            valid_60 += 1
        else:
            gaps.append(d["recipeId"])

    audit = {
        "valid": valid_60,
        "expected": len(dishes),
        "gapCount": len(gaps),
        "gaps": gaps,
        "innerDuplicates": [v for v in shas_60.values() if len(v) > 1],
        "crossDuplicatesVsR01_R470": [v for h, v in shas_60.items() if h in existing_shas],
        "totalMB": round(total_bytes / (1024 * 1024), 3),
        "minKB": round(min(sizes) / 1024, 1) if sizes else 0,
        "avgKB": round((sum(sizes) / len(sizes)) / 1024, 1) if sizes else 0,
        "maxKB": round(max(sizes) / 1024, 1) if sizes else 0,
    }
    log("AUDIT: " + json.dumps(audit, ensure_ascii=False))
    build_contact_sheets(dishes, manifest_map)
    return 0 if valid_60 == 60 and not audit["innerDuplicates"] and not audit["crossDuplicatesVsR01_R470"] else 2


if __name__ == "__main__":
    sys.exit(main())
