import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { haptic } from '../lib/haptics';
import { Pressable } from '../components/ui/Haptic';
import { glass } from '../constants/glassTheme';
import { FocusGate } from '../components/ui/FocusGate';
import { palette, themedStyles } from '../constants/themes';
import { recordWaterDay } from '../lib/storage';
import { INDIAN_FOODS, isNonVeg } from '../lib/indianFoods';

type Meal = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snacks' | 'Pre-workout' | 'Post-workout';

type Food = {
  id: string;
  name: string;
  serving: string;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  fiber: number;
  sugar: number;
  saturatedFat: number;
  sodium: number;
  cholesterol: number;
};

type RecipeIngredient = { food: Food; quantity: number };
type SavedRecipe = { id: string; name: string; servings: number; ingredients: RecipeIngredient[] };

type FoodEntry = Food & {
  entryId: string;
  date: string;
  meal: Meal;
  quantity: number;
};

type ScannedFood = {
  id: string;
  name: string;
  serving?: string;
  quantity?: number;
  calories: number;
  protein: number;
  carbs: number;
  fats: number;
  fiber?: number;
  sugar?: number;
  saturatedFat?: number;
  sodium?: number;
  cholesterol?: number;
};

type FoodScanResponse = { foods?: ScannedFood[]; notes?: string; error?: string };

const STORAGE_KEY = '@fittrack_ai_food_entries_v1';

const PROFILE_STORAGE_KEY = '@fittrack_ai_profile_v1';
const WATER_STORAGE_KEY = '@fittrack_ai_water_log_v1';
const RECIPES_STORAGE_KEY = '@fittrack_ai_saved_recipes_v1';

const DEFAULT_TARGETS = {
  calories: 2900,
  protein: 110,
  carbs: 380,
  fats: 90,
};

type NutritionTargets = typeof DEFAULT_TARGETS;

type SavedProfileTargets = {
  calories?: string | number;
  protein?: string | number;
  carbs?: string | number;
  fats?: string | number;
};

function getPositiveTarget(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

// Approximate nutrition values per serving.
const FOOD_LIBRARY: Food[] = [
  {
    id: 'egg',
    name: 'Boiled egg',
    serving: '1 large egg',
    calories: 78,
    protein: 6.3,
    carbs: 0.6,
    fats: 5.3,
    fiber: 0,
    sugar: 0.6,
    saturatedFat: 1.6,
    sodium: 62,
    cholesterol: 186,
  },
  {
    id: 'banana',
    name: 'Banana',
    serving: '1 medium banana',
    calories: 105,
    protein: 1.3,
    carbs: 27,
    fats: 0.4,
    fiber: 3.1,
    sugar: 14.4,
    saturatedFat: 0.1,
    sodium: 1,
    cholesterol: 0,
  },
  {
    id: 'milk',
    name: 'Whole milk',
    serving: '100 ml',
    calories: 61,
    protein: 3.2,
    carbs: 4.8,
    fats: 3.3,
    fiber: 0,
    sugar: 4.8,
    saturatedFat: 2.1,
    sodium: 43,
    cholesterol: 10,
  },
  {
    id: 'rice',
    name: 'Cooked rice',
    serving: '100 g cooked',
    calories: 130,
    protein: 2.7,
    carbs: 28.2,
    fats: 0.3,
    fiber: 0.4,
    sugar: 0.1,
    saturatedFat: 0.1,
    sodium: 1,
    cholesterol: 0,
  },
  {
    id: 'chicken',
    name: 'Cooked chicken breast',
    serving: '100 g cooked',
    calories: 165,
    protein: 31,
    carbs: 0,
    fats: 3.6,
    fiber: 0,
    sugar: 0,
    saturatedFat: 1.0,
    sodium: 74,
    cholesterol: 85,
  },
  {
    id: 'paneer',
    name: 'Paneer',
    serving: '100 g',
    calories: 265,
    protein: 18.3,
    carbs: 1.2,
    fats: 20.8,
    fiber: 0,
    sugar: 1.2,
    saturatedFat: 13.0,
    sodium: 18,
    cholesterol: 56,
  },
  {
    id: 'oats',
    name: 'Dry oats',
    serving: '40 g',
    calories: 152,
    protein: 5.3,
    carbs: 27.1,
    fats: 2.7,
    fiber: 4.1,
    sugar: 0.4,
    saturatedFat: 0.5,
    sodium: 2,
    cholesterol: 0,
  },
  {
    id: 'curd',
    name: 'Plain curd',
    serving: '100 g',
    calories: 61,
    protein: 3.5,
    carbs: 4.7,
    fats: 3.3,
    fiber: 0,
    sugar: 4.7,
    saturatedFat: 2.1,
    sodium: 46,
    cholesterol: 13,
  },
  {
    id: 'roti',
    name: 'Plain roti',
    serving: '1 medium roti',
    calories: 120,
    protein: 3.5,
    carbs: 18,
    fats: 3.5,
    fiber: 2.5,
    sugar: 0.5,
    saturatedFat: 0.5,
    sodium: 150,
    cholesterol: 0,
  },
  {
    id: 'almonds',
    name: 'Almonds',
    serving: '10 almonds',
    calories: 69,
    protein: 2.5,
    carbs: 2.6,
    fats: 6,
    fiber: 1.5,
    sugar: 0.6,
    saturatedFat: 0.5,
    sodium: 0,
    cholesterol: 0,
  },
  {
    id: 'peanut-butter',
    name: 'Peanut butter',
    serving: '1 tablespoon',
    calories: 94,
    protein: 3.6,
    carbs: 3.2,
    fats: 8,
    fiber: 1,
    sugar: 1.5,
    saturatedFat: 1.6,
    sodium: 75,
    cholesterol: 0,
  },
  {
    id: 'potato',
    name: 'Boiled potato',
    serving: '100 g',
    calories: 87,
    protein: 1.9,
    carbs: 20.1,
    fats: 0.1,
    fiber: 1.8,
    sugar: 1.0,
    saturatedFat: 0.0,
    sodium: 6,
    cholesterol: 0,
  },
  { id: 'roti-chapati', name: 'Roti / Chapati', serving: '1 medium (about 40 g)', calories: 120, protein: 3.5, carbs: 18, fats: 3.5, fiber: 2.5, sugar: 0.5, saturatedFat: 0.5, sodium: 150, cholesterol: 0 },
  { id: 'paratha-plain', name: 'Plain paratha', serving: '1 medium', calories: 220, protein: 5, carbs: 30, fats: 9, fiber: 3, sugar: 1, saturatedFat: 2, sodium: 280, cholesterol: 0 },
  { id: 'aloo-paratha', name: 'Aloo paratha', serving: '1 medium', calories: 260, protein: 6, carbs: 38, fats: 9, fiber: 4, sugar: 2, saturatedFat: 2, sodium: 350, cholesterol: 0 },
  { id: 'rice-cooked', name: 'Cooked white rice', serving: '1 cup cooked (about 158 g)', calories: 205, protein: 4.3, carbs: 44.5, fats: 0.4, fiber: 0.6, sugar: 0.1, saturatedFat: 0.1, sodium: 2, cholesterol: 0 },
  { id: 'brown-rice', name: 'Cooked brown rice', serving: '1 cup cooked', calories: 216, protein: 5, carbs: 45, fats: 1.8, fiber: 3.5, sugar: 0.7, saturatedFat: 0.4, sodium: 10, cholesterol: 0 },
  { id: 'dal-tadka', name: 'Dal tadka', serving: '1 bowl (about 180 g)', calories: 190, protein: 9, carbs: 24, fats: 6, fiber: 6, sugar: 3, saturatedFat: 1.5, sodium: 480, cholesterol: 0 },
  { id: 'moong-dal', name: 'Cooked moong dal', serving: '1 bowl (about 180 g)', calories: 150, protein: 10, carbs: 26, fats: 1, fiber: 7, sugar: 2, saturatedFat: 0.2, sodium: 250, cholesterol: 0 },
  { id: 'rajma', name: 'Rajma curry', serving: '1 bowl (about 180 g)', calories: 230, protein: 12, carbs: 35, fats: 5, fiber: 9, sugar: 4, saturatedFat: 1, sodium: 500, cholesterol: 0 },
  { id: 'chole', name: 'Chole / chickpea curry', serving: '1 bowl (about 180 g)', calories: 280, protein: 12, carbs: 38, fats: 9, fiber: 9, sugar: 5, saturatedFat: 1.2, sodium: 550, cholesterol: 0 },
  { id: 'paneer-bhurji', name: 'Paneer bhurji', serving: '1 bowl (about 150 g)', calories: 300, protein: 18, carbs: 10, fats: 21, fiber: 2, sugar: 5, saturatedFat: 9, sodium: 500, cholesterol: 55 },
  { id: 'palak-paneer', name: 'Palak paneer', serving: '1 bowl (about 180 g)', calories: 280, protein: 13, carbs: 12, fats: 20, fiber: 4, sugar: 4, saturatedFat: 8, sodium: 550, cholesterol: 45 },
  { id: 'curd-dahi', name: 'Plain curd / dahi', serving: '1 bowl (150 g)', calories: 92, protein: 5.3, carbs: 7, fats: 4.8, fiber: 0, sugar: 7, saturatedFat: 3, sodium: 75, cholesterol: 18 },
  { id: 'lassi-sweet', name: 'Sweet lassi', serving: '1 glass (250 ml)', calories: 210, protein: 7, carbs: 32, fats: 6, fiber: 0, sugar: 30, saturatedFat: 3.5, sodium: 120, cholesterol: 20 },
  { id: 'idli', name: 'Idli', serving: '2 medium idlis', calories: 120, protein: 4, carbs: 25, fats: 0.6, fiber: 2, sugar: 1, saturatedFat: 0.1, sodium: 300, cholesterol: 0 },
  { id: 'dosa-plain', name: 'Plain dosa', serving: '1 medium dosa', calories: 168, protein: 4, carbs: 28, fats: 4.5, fiber: 1.5, sugar: 1, saturatedFat: 0.8, sodium: 350, cholesterol: 0 },
  { id: 'masala-dosa', name: 'Masala dosa', serving: '1 medium', calories: 350, protein: 7, carbs: 54, fats: 12, fiber: 4, sugar: 4, saturatedFat: 2, sodium: 650, cholesterol: 0 },
  { id: 'sambar', name: 'Sambar', serving: '1 bowl (200 ml)', calories: 110, protein: 5, carbs: 17, fats: 2.5, fiber: 5, sugar: 5, saturatedFat: 0.5, sodium: 550, cholesterol: 0 },
  { id: 'poha', name: 'Poha', serving: '1 bowl (about 200 g)', calories: 250, protein: 5, carbs: 42, fats: 7, fiber: 3, sugar: 3, saturatedFat: 1, sodium: 450, cholesterol: 0 },
  { id: 'upma', name: 'Vegetable upma', serving: '1 bowl (about 200 g)', calories: 230, protein: 6, carbs: 36, fats: 7, fiber: 4, sugar: 4, saturatedFat: 1, sodium: 450, cholesterol: 0 },
  { id: 'besan-chilla', name: 'Besan chilla', serving: '2 medium', calories: 220, protein: 10, carbs: 28, fats: 7, fiber: 5, sugar: 3, saturatedFat: 0.8, sodium: 400, cholesterol: 0 },
  { id: 'sprouts', name: 'Moong sprouts', serving: '1 cup (about 100 g)', calories: 30, protein: 3, carbs: 6, fats: 0.2, fiber: 2, sugar: 4, saturatedFat: 0, sodium: 6, cholesterol: 0 },
  { id: 'peanuts', name: 'Roasted peanuts', serving: '30 g handful', calories: 170, protein: 7, carbs: 5, fats: 14, fiber: 2.5, sugar: 1.5, saturatedFat: 2, sodium: 120, cholesterol: 0 },
  { id: 'chicken-breast', name: 'Cooked chicken breast', serving: '100 g', calories: 165, protein: 31, carbs: 0, fats: 3.6, fiber: 0, sugar: 0, saturatedFat: 1, sodium: 74, cholesterol: 85 },
  { id: 'chicken-curry', name: 'Chicken curry', serving: '1 bowl (about 200 g)', calories: 300, protein: 25, carbs: 10, fats: 18, fiber: 2, sugar: 4, saturatedFat: 5, sodium: 650, cholesterol: 105 },
  { id: 'tandoori-chicken', name: 'Tandoori chicken', serving: '1 medium piece (about 120 g)', calories: 220, protein: 30, carbs: 3, fats: 9, fiber: 0.5, sugar: 1, saturatedFat: 2.5, sodium: 500, cholesterol: 100 },
  { id: 'chicken-biryani', name: 'Chicken biryani', serving: '1 plate (about 300 g)', calories: 500, protein: 25, carbs: 65, fats: 15, fiber: 3, sugar: 4, saturatedFat: 4, sodium: 900, cholesterol: 100 },
  { id: 'mutton-curry', name: 'Mutton curry', serving: '1 bowl (about 200 g)', calories: 380, protein: 25, carbs: 8, fats: 27, fiber: 1, sugar: 3, saturatedFat: 11, sodium: 650, cholesterol: 100 },
  { id: 'fish-cooked', name: 'Cooked fish', serving: '100 g', calories: 140, protein: 24, carbs: 0, fats: 4.5, fiber: 0, sugar: 0, saturatedFat: 1, sodium: 80, cholesterol: 60 },
  { id: 'fish-curry', name: 'Fish curry', serving: '1 bowl (about 200 g)', calories: 240, protein: 22, carbs: 8, fats: 13, fiber: 1, sugar: 4, saturatedFat: 4, sodium: 600, cholesterol: 75 },
  { id: 'prawn-cooked', name: 'Cooked prawns', serving: '100 g', calories: 99, protein: 24, carbs: 0.2, fats: 0.3, fiber: 0, sugar: 0, saturatedFat: 0.1, sodium: 111, cholesterol: 189 },
  { id: 'egg-boiled-2', name: 'Boiled eggs', serving: '2 large eggs', calories: 156, protein: 12.6, carbs: 1.2, fats: 10.6, fiber: 0, sugar: 1.2, saturatedFat: 3.2, sodium: 124, cholesterol: 372 },
  { id: 'omelette', name: 'Omelette', serving: '2 eggs cooked with a little oil', calories: 220, protein: 13, carbs: 2, fats: 17, fiber: 0, sugar: 1, saturatedFat: 5, sodium: 300, cholesterol: 370 },
  { id: 'egg-bhurji', name: 'Egg bhurji', serving: '1 bowl (2 eggs)', calories: 250, protein: 14, carbs: 5, fats: 19, fiber: 1, sugar: 3, saturatedFat: 5, sodium: 450, cholesterol: 370 },
  { id: 'milk-tea', name: 'Milk tea with sugar', serving: '1 cup (150 ml)', calories: 90, protein: 2.5, carbs: 13, fats: 3, fiber: 0, sugar: 12, saturatedFat: 1.8, sodium: 40, cholesterol: 8 },
  { id: 'chai-no-sugar', name: 'Milk tea without sugar', serving: '1 cup (150 ml)', calories: 50, protein: 2.5, carbs: 5, fats: 2, fiber: 0, sugar: 4, saturatedFat: 1.2, sodium: 40, cholesterol: 8 },
  { id: 'samosa', name: 'Vegetable samosa', serving: '1 medium', calories: 260, protein: 5, carbs: 30, fats: 14, fiber: 3, sugar: 2, saturatedFat: 4, sodium: 420, cholesterol: 0 },
  { id: 'vada-pav', name: 'Vada pav', serving: '1 serving', calories: 290, protein: 7, carbs: 42, fats: 11, fiber: 4, sugar: 4, saturatedFat: 2, sodium: 650, cholesterol: 0 },
  { id: 'pav-bhaji', name: 'Pav bhaji', serving: '1 plate with 2 pav', calories: 450, protein: 10, carbs: 62, fats: 18, fiber: 7, sugar: 9, saturatedFat: 6, sodium: 1000, cholesterol: 0 },
  { id: 'gulab-jamun', name: 'Gulab jamun', serving: '2 small pieces', calories: 300, protein: 5, carbs: 48, fats: 10, fiber: 0.5, sugar: 40, saturatedFat: 5, sodium: 150, cholesterol: 20 },
  { id: 'roasted-chana', name: 'Roasted chana', serving: '30 g handful', calories: 115, protein: 6, carbs: 18, fats: 2, fiber: 5, sugar: 1, saturatedFat: 0.3, sodium: 120, cholesterol: 0 },
  { id: 'oats-cooked', name: 'Cooked oats', serving: '1 bowl (about 234 g)', calories: 166, protein: 5.9, carbs: 28, fats: 3.6, fiber: 4, sugar: 1, saturatedFat: 0.7, sodium: 9, cholesterol: 0 },
  { id: 'whey-protein', name: 'Whey protein powder', serving: '1 scoop (30 g; check label)', calories: 120, protein: 24, carbs: 3, fats: 2, fiber: 0, sugar: 2, saturatedFat: 1, sodium: 100, cholesterol: 50 },
  // Expanded Indian food library: typical estimates; actual recipes and portions vary.
  { id: 'besan-ladoo', name: 'Besan ladoo', serving: '1 medium ladoo', calories: 180, protein: 4, carbs: 20, fats: 10, fiber: 2, sugar: 12, saturatedFat: 4, sodium: 80, cholesterol: 10 },
  { id: 'jalebi', name: 'Jalebi', serving: '2 small pieces (about 50 g)', calories: 220, protein: 2, carbs: 35, fats: 8, fiber: 0.5, sugar: 25, saturatedFat: 2, sodium: 180, cholesterol: 5 },
  { id: 'kheer', name: 'Rice kheer', serving: '1 small bowl (150 g)', calories: 190, protein: 5, carbs: 30, fats: 6, fiber: 0.5, sugar: 22, saturatedFat: 3, sodium: 100, cholesterol: 15 },
  { id: 'rasgulla', name: 'Rasgulla', serving: '2 pieces', calories: 160, protein: 4, carbs: 34, fats: 0.5, fiber: 0, sugar: 28, saturatedFat: 0.1, sodium: 90, cholesterol: 2 },
  { id: 'rasmalai', name: 'Rasmalai', serving: '1 piece', calories: 180, protein: 6, carbs: 22, fats: 7, fiber: 0, sugar: 18, saturatedFat: 4, sodium: 100, cholesterol: 25 },
  { id: 'dhokla', name: 'Khaman dhokla', serving: '2 pieces (100 g)', calories: 160, protein: 6, carbs: 24, fats: 4, fiber: 3, sugar: 5, saturatedFat: 0.5, sodium: 450, cholesterol: 0 },
  { id: 'thepla', name: 'Methi thepla', serving: '2 medium theplas', calories: 260, protein: 7, carbs: 36, fats: 10, fiber: 5, sugar: 3, saturatedFat: 2, sodium: 550, cholesterol: 0 },
  { id: 'puri', name: 'Puri', serving: '2 medium puris', calories: 220, protein: 4, carbs: 28, fats: 10, fiber: 2, sugar: 1, saturatedFat: 2, sodium: 250, cholesterol: 0 },
  { id: 'bhatura', name: 'Bhatura', serving: '1 medium', calories: 300, protein: 7, carbs: 42, fats: 12, fiber: 2, sugar: 2, saturatedFat: 3, sodium: 450, cholesterol: 0 },
  { id: 'chole-bhature', name: 'Chole bhature', serving: '1 plate (1 bhatura + chole)', calories: 600, protein: 18, carbs: 78, fats: 25, fiber: 12, sugar: 8, saturatedFat: 5, sodium: 1100, cholesterol: 5 },
  { id: 'dal-makhani', name: 'Dal makhani', serving: '1 bowl (200 g)', calories: 300, protein: 12, carbs: 30, fats: 14, fiber: 8, sugar: 4, saturatedFat: 6, sodium: 650, cholesterol: 15 },
  { id: 'kadhi-pakora', name: 'Kadhi pakora', serving: '1 bowl (200 g)', calories: 250, protein: 8, carbs: 24, fats: 13, fiber: 3, sugar: 6, saturatedFat: 5, sodium: 700, cholesterol: 20 },
  { id: 'khichdi', name: 'Moong dal khichdi', serving: '1 bowl (250 g)', calories: 280, protein: 10, carbs: 48, fats: 5, fiber: 6, sugar: 3, saturatedFat: 1, sodium: 500, cholesterol: 0 },
  { id: 'veg-pulao', name: 'Vegetable pulao', serving: '1 cup (200 g)', calories: 300, protein: 6, carbs: 52, fats: 8, fiber: 4, sugar: 5, saturatedFat: 1.5, sodium: 550, cholesterol: 0 },
  { id: 'jeera-rice', name: 'Jeera rice', serving: '1 cup (200 g)', calories: 280, protein: 5, carbs: 48, fats: 7, fiber: 1, sugar: 0.5, saturatedFat: 1.5, sodium: 350, cholesterol: 0 },
  { id: 'lemon-rice', name: 'Lemon rice', serving: '1 cup (200 g)', calories: 320, protein: 6, carbs: 48, fats: 11, fiber: 3, sugar: 2, saturatedFat: 1.5, sodium: 500, cholesterol: 0 },
  { id: 'curd-rice', name: 'Curd rice', serving: '1 bowl (250 g)', calories: 280, protein: 8, carbs: 45, fats: 7, fiber: 1, sugar: 5, saturatedFat: 3, sodium: 450, cholesterol: 15 },
  { id: 'idli-sambar', name: 'Idli with sambar', serving: '2 idlis + 1 bowl sambar', calories: 230, protein: 9, carbs: 42, fats: 3, fiber: 6, sugar: 5, saturatedFat: 0.5, sodium: 650, cholesterol: 0 },
  { id: 'uttapam', name: 'Vegetable uttapam', serving: '1 medium', calories: 220, protein: 6, carbs: 35, fats: 6, fiber: 3, sugar: 4, saturatedFat: 1, sodium: 500, cholesterol: 0 },
  { id: 'medu-vada', name: 'Medu vada', serving: '2 medium pieces', calories: 280, protein: 8, carbs: 32, fats: 14, fiber: 4, sugar: 2, saturatedFat: 2, sodium: 500, cholesterol: 0 },
  { id: 'appam', name: 'Appam', serving: '2 medium appams', calories: 220, protein: 4, carbs: 44, fats: 3, fiber: 2, sugar: 2, saturatedFat: 0.5, sodium: 300, cholesterol: 0 },
  { id: 'upma-plain', name: 'Rava upma', serving: '1 bowl (200 g)', calories: 230, protein: 6, carbs: 38, fats: 6, fiber: 3, sugar: 3, saturatedFat: 1, sodium: 450, cholesterol: 0 },
  { id: 'momos-veg', name: 'Vegetable momos', serving: '6 steamed pieces', calories: 240, protein: 7, carbs: 40, fats: 5, fiber: 4, sugar: 4, saturatedFat: 1, sodium: 600, cholesterol: 0 },
  { id: 'momos-chicken', name: 'Chicken momos', serving: '6 steamed pieces', calories: 300, protein: 16, carbs: 36, fats: 9, fiber: 2, sugar: 3, saturatedFat: 2.5, sodium: 700, cholesterol: 55 },
  { id: 'veg-fried-rice', name: 'Vegetable fried rice', serving: '1 plate (250 g)', calories: 400, protein: 8, carbs: 62, fats: 13, fiber: 5, sugar: 6, saturatedFat: 2.5, sodium: 900, cholesterol: 0 },
  { id: 'hakka-noodles', name: 'Veg Hakka noodles', serving: '1 plate (250 g)', calories: 420, protein: 9, carbs: 62, fats: 14, fiber: 5, sugar: 7, saturatedFat: 3, sodium: 1000, cholesterol: 0 },
  { id: 'veg-manchurian', name: 'Veg Manchurian', serving: '1 bowl (200 g)', calories: 320, protein: 6, carbs: 35, fats: 17, fiber: 4, sugar: 10, saturatedFat: 2.5, sodium: 1000, cholesterol: 0 },
  { id: 'pani-puri', name: 'Pani puri / golgappa', serving: '6 pieces', calories: 250, protein: 5, carbs: 38, fats: 9, fiber: 4, sugar: 6, saturatedFat: 1.5, sodium: 700, cholesterol: 0 },
  { id: 'bhel-puri', name: 'Bhel puri', serving: '1 plate (150 g)', calories: 280, protein: 6, carbs: 48, fats: 8, fiber: 5, sugar: 8, saturatedFat: 1.5, sodium: 650, cholesterol: 0 },
  { id: 'dahi-puri', name: 'Dahi puri', serving: '6 pieces', calories: 350, protein: 8, carbs: 48, fats: 14, fiber: 4, sugar: 12, saturatedFat: 4, sodium: 700, cholesterol: 15 },
  { id: 'sev-poha', name: 'Poha with sev', serving: '1 bowl (220 g)', calories: 320, protein: 6, carbs: 48, fats: 11, fiber: 4, sugar: 4, saturatedFat: 2, sodium: 650, cholesterol: 0 },
  { id: 'misal-pav', name: 'Misal pav', serving: '1 plate with 2 pav', calories: 500, protein: 16, carbs: 70, fats: 17, fiber: 12, sugar: 8, saturatedFat: 3, sodium: 1200, cholesterol: 0 },
  { id: 'pav', name: 'Pav', serving: '1 bun (50 g)', calories: 140, protein: 4, carbs: 26, fats: 2.5, fiber: 1, sugar: 3, saturatedFat: 0.8, sodium: 250, cholesterol: 0 },
  { id: 'makki-roti', name: 'Makki ki roti', serving: '1 medium roti', calories: 180, protein: 4, carbs: 35, fats: 3, fiber: 4, sugar: 1, saturatedFat: 0.5, sodium: 200, cholesterol: 0 },
  { id: 'bajra-roti', name: 'Bajra roti', serving: '1 medium roti', calories: 190, protein: 5, carbs: 34, fats: 4, fiber: 5, sugar: 1, saturatedFat: 0.8, sodium: 220, cholesterol: 0 },
  { id: 'jowar-roti', name: 'Jowar roti', serving: '1 medium roti', calories: 150, protein: 4, carbs: 30, fats: 2, fiber: 4, sugar: 0.5, saturatedFat: 0.4, sodium: 180, cholesterol: 0 },
  { id: 'missi-roti', name: 'Missi roti', serving: '1 medium roti', calories: 180, protein: 6, carbs: 28, fats: 5, fiber: 4, sugar: 2, saturatedFat: 1, sodium: 350, cholesterol: 0 },
  { id: 'methi-paratha', name: 'Methi paratha', serving: '1 medium', calories: 230, protein: 6, carbs: 32, fats: 9, fiber: 4, sugar: 2, saturatedFat: 2, sodium: 350, cholesterol: 0 },
  { id: 'gobi-paratha', name: 'Gobi paratha', serving: '1 medium', calories: 250, protein: 6, carbs: 38, fats: 8, fiber: 4, sugar: 3, saturatedFat: 1.5, sodium: 400, cholesterol: 0 },
  { id: 'paneer-paratha', name: 'Paneer paratha', serving: '1 medium', calories: 320, protein: 12, carbs: 38, fats: 13, fiber: 4, sugar: 3, saturatedFat: 5, sodium: 500, cholesterol: 25 },
  { id: 'bhindi-sabzi', name: 'Bhindi sabzi', serving: '1 bowl (150 g)', calories: 140, protein: 3, carbs: 16, fats: 8, fiber: 5, sugar: 4, saturatedFat: 1, sodium: 400, cholesterol: 0 },
  { id: 'aloo-gobi', name: 'Aloo gobi', serving: '1 bowl (180 g)', calories: 180, protein: 4, carbs: 25, fats: 8, fiber: 6, sugar: 5, saturatedFat: 1.5, sodium: 450, cholesterol: 0 },
  { id: 'mixed-veg', name: 'Mixed vegetable sabzi', serving: '1 bowl (180 g)', calories: 160, protein: 5, carbs: 22, fats: 7, fiber: 6, sugar: 7, saturatedFat: 1.5, sodium: 450, cholesterol: 0 },
  { id: 'baingan-bharta', name: 'Baingan bharta', serving: '1 bowl (180 g)', calories: 150, protein: 3, carbs: 18, fats: 8, fiber: 7, sugar: 8, saturatedFat: 1.5, sodium: 400, cholesterol: 0 },
  { id: 'lauki-sabzi', name: 'Lauki sabzi', serving: '1 bowl (180 g)', calories: 100, protein: 3, carbs: 12, fats: 5, fiber: 3, sugar: 5, saturatedFat: 1, sodium: 350, cholesterol: 0 },
  { id: 'palak-sabzi', name: 'Palak sabzi', serving: '1 bowl (150 g)', calories: 110, protein: 4, carbs: 10, fats: 6, fiber: 4, sugar: 2, saturatedFat: 1, sodium: 400, cholesterol: 0 },
  { id: 'karela-sabzi', name: 'Karela sabzi', serving: '1 bowl (150 g)', calories: 130, protein: 3, carbs: 14, fats: 7, fiber: 5, sugar: 3, saturatedFat: 1, sodium: 450, cholesterol: 0 },
  { id: 'chicken-tikka', name: 'Chicken tikka', serving: '150 g', calories: 250, protein: 38, carbs: 5, fats: 9, fiber: 1, sugar: 2, saturatedFat: 2.5, sodium: 600, cholesterol: 110 },
  { id: 'butter-chicken', name: 'Butter chicken', serving: '1 bowl (200 g)', calories: 420, protein: 28, carbs: 12, fats: 29, fiber: 2, sugar: 7, saturatedFat: 12, sodium: 750, cholesterol: 120 },
  { id: 'chicken-keema', name: 'Chicken keema', serving: '1 bowl (180 g)', calories: 300, protein: 28, carbs: 8, fats: 17, fiber: 2, sugar: 4, saturatedFat: 4, sodium: 650, cholesterol: 100 },
  { id: 'egg-curry', name: 'Egg curry', serving: '2 eggs with gravy (200 g)', calories: 300, protein: 17, carbs: 12, fats: 20, fiber: 3, sugar: 5, saturatedFat: 5, sodium: 700, cholesterol: 370 },
  { id: 'fish-tikka', name: 'Fish tikka', serving: '150 g', calories: 220, protein: 32, carbs: 4, fats: 8, fiber: 0, sugar: 1, saturatedFat: 2, sodium: 500, cholesterol: 75 },
  { id: 'rohu-curry', name: 'Rohu fish curry', serving: '1 bowl (200 g)', calories: 260, protein: 23, carbs: 8, fats: 15, fiber: 1, sugar: 3, saturatedFat: 4, sodium: 600, cholesterol: 80 },
  { id: 'prawn-curry', name: 'Prawn curry', serving: '1 bowl (200 g)', calories: 230, protein: 22, carbs: 10, fats: 11, fiber: 2, sugar: 4, saturatedFat: 3, sodium: 650, cholesterol: 180 },
  { id: 'chicken-keema-pav', name: 'Chicken keema with pav', serving: '1 serving', calories: 450, protein: 30, carbs: 48, fats: 16, fiber: 3, sugar: 5, saturatedFat: 4, sodium: 1000, cholesterol: 100 },
  { id: 'mutton-biryani', name: 'Mutton biryani', serving: '1 plate (300 g)', calories: 550, protein: 25, carbs: 65, fats: 22, fiber: 3, sugar: 4, saturatedFat: 7, sodium: 1000, cholesterol: 100 },
  { id: 'egg-biryani', name: 'Egg biryani', serving: '1 plate (300 g)', calories: 450, protein: 14, carbs: 65, fats: 14, fiber: 3, sugar: 5, saturatedFat: 3, sodium: 850, cholesterol: 370 },
  { id: 'chicken-roll', name: 'Chicken kathi roll', serving: '1 roll', calories: 400, protein: 24, carbs: 42, fats: 15, fiber: 3, sugar: 5, saturatedFat: 4, sodium: 900, cholesterol: 80 },
  { id: 'omelette-roll', name: 'Egg roll', serving: '1 roll', calories: 350, protein: 13, carbs: 42, fats: 14, fiber: 3, sugar: 4, saturatedFat: 4, sodium: 750, cholesterol: 190 },
  { id: 'boiled-egg', name: 'Boiled egg', serving: '1 large egg', calories: 78, protein: 6.3, carbs: 0.6, fats: 5.3, fiber: 0, sugar: 0.6, saturatedFat: 1.6, sodium: 62, cholesterol: 186 },
  { id: 'egg-white', name: 'Egg white', serving: '1 large egg white', calories: 17, protein: 3.6, carbs: 0.2, fats: 0.1, fiber: 0, sugar: 0.2, saturatedFat: 0, sodium: 55, cholesterol: 0 },
  { id: 'soy-chunks', name: 'Cooked soya chunks', serving: '50 g dry soya chunks (prepared)', calories: 172, protein: 26, carbs: 16, fats: 0.5, fiber: 8, sugar: 3, saturatedFat: 0.1, sodium: 20, cholesterol: 0 },
  { id: 'tofu', name: 'Firm tofu', serving: '100 g', calories: 144, protein: 17, carbs: 3, fats: 9, fiber: 2, sugar: 0.5, saturatedFat: 1.3, sodium: 14, cholesterol: 0 },
  { id: 'sattu-drink', name: 'Sattu drink (unsweetened)', serving: '1 glass (250 ml)', calories: 160, protein: 8, carbs: 24, fats: 3, fiber: 6, sugar: 2, saturatedFat: 0.5, sodium: 250, cholesterol: 0 },
  { id: 'sprouts-chaat', name: 'Moong sprouts chaat', serving: '1 bowl (180 g)', calories: 130, protein: 9, carbs: 22, fats: 2, fiber: 7, sugar: 5, saturatedFat: 0.3, sodium: 350, cholesterol: 0 },
  { id: 'makhana', name: 'Roasted makhana', serving: '30 g', calories: 110, protein: 3, carbs: 20, fats: 1, fiber: 3, sugar: 1, saturatedFat: 0.2, sodium: 100, cholesterol: 0 },
  { id: 'apple', name: 'Apple with skin', serving: '1 medium apple', calories: 95, protein: 0.5, carbs: 25, fats: 0.3, fiber: 4.4, sugar: 19, saturatedFat: 0.1, sodium: 2, cholesterol: 0 },
  { id: 'mango', name: 'Mango', serving: '1 cup sliced (165 g)', calories: 99, protein: 1.4, carbs: 25, fats: 0.6, fiber: 2.6, sugar: 23, saturatedFat: 0.2, sodium: 2, cholesterol: 0 },
  { id: 'papaya', name: 'Papaya', serving: '1 cup cubes (145 g)', calories: 62, protein: 0.7, carbs: 16, fats: 0.4, fiber: 2.5, sugar: 11, saturatedFat: 0.1, sodium: 8, cholesterol: 0 },
  { id: 'orange', name: 'Orange', serving: '1 medium orange', calories: 62, protein: 1.2, carbs: 15, fats: 0.2, fiber: 3.1, sugar: 12, saturatedFat: 0, sodium: 0, cholesterol: 0 },
  { id: 'coconut-water', name: 'Coconut water', serving: '1 glass (250 ml)', calories: 46, protein: 1.7, carbs: 9, fats: 0.5, fiber: 2.6, sugar: 6, saturatedFat: 0.2, sodium: 252, cholesterol: 0 },
  { id: 'filter-coffee', name: 'Indian filter coffee with milk and sugar', serving: '1 cup (150 ml)', calories: 100, protein: 3, carbs: 14, fats: 3, fiber: 0, sugar: 12, saturatedFat: 2, sodium: 45, cholesterol: 8 },
  { id: 'buttermilk', name: 'Chaas / salted buttermilk', serving: '1 glass (250 ml)', calories: 60, protein: 3, carbs: 7, fats: 2, fiber: 0, sugar: 6, saturatedFat: 1.2, sodium: 350, cholesterol: 8 },
  { id: 'milk-full-fat', name: 'Whole milk', serving: '1 glass (250 ml)', calories: 153, protein: 8, carbs: 12, fats: 8, fiber: 0, sugar: 12, saturatedFat: 5, sodium: 105, cholesterol: 25 },
  { id: 'milk-toned', name: 'Toned milk', serving: '1 glass (250 ml)', calories: 120, protein: 8, carbs: 12, fats: 4, fiber: 0, sugar: 12, saturatedFat: 2.5, sodium: 110, cholesterol: 15 },
  { id: 'chicken-soup', name: 'Chicken soup', serving: '1 bowl (250 ml)', calories: 120, protein: 12, carbs: 8, fats: 4, fiber: 1, sugar: 2, saturatedFat: 1, sodium: 650, cholesterol: 30 },
  { id: 'mutton-keema', name: 'Mutton keema', serving: '1 bowl (180 g)', calories: 360, protein: 25, carbs: 8, fats: 25, fiber: 1, sugar: 3, saturatedFat: 10, sodium: 650, cholesterol: 95 },
  // More Indian foods: typical home / restaurant estimates; calories worked out from the macros. Real recipes and portions vary.
  { id: 'pesarattu', name: 'Pesarattu (moong dosa)', serving: '2 medium (160 g)', calories: 180, protein: 10, carbs: 26, fats: 4, fiber: 6, sugar: 2, saturatedFat: 0.8, sodium: 350, cholesterol: 0 },
  { id: 'ragi-dosa', name: 'Ragi dosa', serving: '2 medium', calories: 210, protein: 5, carbs: 34, fats: 6, fiber: 4, sugar: 1, saturatedFat: 1, sodium: 300, cholesterol: 0 },
  { id: 'rava-dosa', name: 'Rava dosa', serving: '1 large', calories: 215, protein: 4, carbs: 34, fats: 7, fiber: 1.5, sugar: 1, saturatedFat: 1.5, sodium: 350, cholesterol: 0 },
  { id: 'set-dosa', name: 'Set dosa', serving: '2 pieces', calories: 200, protein: 5, carbs: 36, fats: 4, fiber: 1.5, sugar: 2, saturatedFat: 0.8, sodium: 320, cholesterol: 0 },
  { id: 'neer-dosa', name: 'Neer dosa', serving: '2 pieces', calories: 120, protein: 2, carbs: 24, fats: 2, fiber: 1, sugar: 0.5, saturatedFat: 1.2, sodium: 200, cholesterol: 0 },
  { id: 'paniyaram', name: 'Kuzhi paniyaram', serving: '4 pieces', calories: 180, protein: 4, carbs: 28, fats: 6, fiber: 2, sugar: 1, saturatedFat: 1, sodium: 300, cholesterol: 0 },
  { id: 'puttu', name: 'Puttu with coconut', serving: '1 cup (150 g)', calories: 205, protein: 4, carbs: 36, fats: 5, fiber: 3, sugar: 1, saturatedFat: 3.5, sodium: 120, cholesterol: 0 },
  { id: 'idiyappam', name: 'Idiyappam (string hoppers)', serving: '3 pieces', calories: 150, protein: 3, carbs: 32, fats: 1, fiber: 1, sugar: 0.5, saturatedFat: 0.2, sodium: 100, cholesterol: 0 },
  { id: 'pongal', name: 'Ven pongal', serving: '1 bowl (200 g)', calories: 255, protein: 7, carbs: 36, fats: 9, fiber: 3, sugar: 1, saturatedFat: 3, sodium: 450, cholesterol: 10 },
  { id: 'bisi-bele-bath', name: 'Bisi bele bath', serving: '1 bowl (250 g)', calories: 300, protein: 9, carbs: 48, fats: 8, fiber: 6, sugar: 3, saturatedFat: 2, sodium: 600, cholesterol: 0 },
  { id: 'tomato-rice', name: 'Tomato rice', serving: '1 bowl (200 g)', calories: 255, protein: 4, carbs: 46, fats: 6, fiber: 2, sugar: 3, saturatedFat: 1, sodium: 500, cholesterol: 0 },
  { id: 'puliyogare', name: 'Tamarind rice (puliyogare)', serving: '1 bowl (200 g)', calories: 280, protein: 4, carbs: 48, fats: 8, fiber: 2, sugar: 3, saturatedFat: 1.2, sodium: 550, cholesterol: 0 },
  { id: 'coconut-rice', name: 'Coconut rice', serving: '1 bowl (200 g)', calories: 280, protein: 4, carbs: 44, fats: 10, fiber: 2, sugar: 1, saturatedFat: 6, sodium: 300, cholesterol: 0 },
  { id: 'sabudana-khichdi', name: 'Sabudana khichdi', serving: '1 plate (150 g)', calories: 285, protein: 3, carbs: 46, fats: 10, fiber: 1.5, sugar: 1, saturatedFat: 2, sodium: 300, cholesterol: 0 },
  { id: 'sabudana-vada', name: 'Sabudana vada', serving: '2 pieces', calories: 240, protein: 3, carbs: 30, fats: 12, fiber: 1.5, sugar: 0.5, saturatedFat: 3, sodium: 300, cholesterol: 0 },
  { id: 'thalipeeth', name: 'Thalipeeth', serving: '2 medium', calories: 255, protein: 8, carbs: 36, fats: 9, fiber: 5, sugar: 1, saturatedFat: 1.5, sodium: 400, cholesterol: 0 },
  { id: 'akki-roti', name: 'Akki roti', serving: '1 medium', calories: 180, protein: 3, carbs: 28, fats: 6, fiber: 2, sugar: 1, saturatedFat: 1.5, sodium: 250, cholesterol: 0 },
  { id: 'ragi-roti', name: 'Ragi roti', serving: '1 medium', calories: 145, protein: 3, carbs: 27, fats: 3, fiber: 3, sugar: 0.5, saturatedFat: 0.5, sodium: 150, cholesterol: 0 },
  { id: 'ragi-mudde', name: 'Ragi mudde (ragi ball)', serving: '1 ball (150 g)', calories: 160, protein: 4, carbs: 34, fats: 1, fiber: 4, sugar: 0.5, saturatedFat: 0.2, sodium: 10, cholesterol: 0 },
  { id: 'aloo-tikki', name: 'Aloo tikki', serving: '2 pieces', calories: 260, protein: 4, carbs: 34, fats: 12, fiber: 3, sugar: 1, saturatedFat: 2, sodium: 420, cholesterol: 0 },
  { id: 'khasta-kachori', name: 'Khasta kachori', serving: '1 piece', calories: 230, protein: 4, carbs: 24, fats: 13, fiber: 2, sugar: 1, saturatedFat: 3, sodium: 250, cholesterol: 0 },
  { id: 'bread-pakora', name: 'Bread pakora', serving: '2 pieces', calories: 280, protein: 7, carbs: 32, fats: 14, fiber: 2, sugar: 2, saturatedFat: 3, sodium: 500, cholesterol: 0 },
  { id: 'onion-pakoda', name: 'Onion pakoda', serving: '5-6 pieces (80 g)', calories: 215, protein: 4, carbs: 20, fats: 13, fiber: 2, sugar: 3, saturatedFat: 1.5, sodium: 350, cholesterol: 0 },
  { id: 'mirchi-bajji', name: 'Mirchi bajji', serving: '2 pieces', calories: 175, protein: 3, carbs: 18, fats: 10, fiber: 2, sugar: 2, saturatedFat: 1.2, sodium: 300, cholesterol: 0 },
  { id: 'aloo-bonda', name: 'Aloo bonda', serving: '2 pieces', calories: 245, protein: 4, carbs: 30, fats: 12, fiber: 2, sugar: 1, saturatedFat: 2, sodium: 350, cholesterol: 0 },
  { id: 'dahi-vada', name: 'Dahi vada', serving: '2 pieces with curd', calories: 215, protein: 8, carbs: 28, fats: 8, fiber: 2, sugar: 6, saturatedFat: 2.5, sodium: 350, cholesterol: 10 },
  { id: 'sev-puri', name: 'Sev puri', serving: '6 pieces', calories: 270, protein: 5, carbs: 36, fats: 12, fiber: 3, sugar: 4, saturatedFat: 2, sodium: 500, cholesterol: 0 },
  { id: 'ragda-pattice', name: 'Ragda pattice', serving: '1 plate', calories: 315, protein: 10, carbs: 46, fats: 10, fiber: 8, sugar: 4, saturatedFat: 2, sodium: 650, cholesterol: 0 },
  { id: 'corn-chaat', name: 'Corn chaat', serving: '1 bowl', calories: 180, protein: 4, carbs: 30, fats: 5, fiber: 3, sugar: 3, saturatedFat: 1, sodium: 300, cholesterol: 0 },
  { id: 'aloo-chaat', name: 'Aloo chaat', serving: '1 bowl (150 g)', calories: 205, protein: 3, carbs: 30, fats: 8, fiber: 3, sugar: 2, saturatedFat: 1, sodium: 450, cholesterol: 0 },
  { id: 'murukku', name: 'Murukku', serving: '3 pieces (30 g)', calories: 145, protein: 2, carbs: 18, fats: 7, fiber: 1, sugar: 0, saturatedFat: 1.5, sodium: 250, cholesterol: 0 },
  { id: 'mathri', name: 'Mathri', serving: '3 pieces', calories: 145, protein: 2, carbs: 16, fats: 8, fiber: 1, sugar: 0, saturatedFat: 2, sodium: 200, cholesterol: 0 },
  { id: 'chakli', name: 'Chakli', serving: '2 pieces', calories: 145, protein: 2, carbs: 18, fats: 7, fiber: 1, sugar: 0, saturatedFat: 1.5, sodium: 240, cholesterol: 0 },
  { id: 'namkeen-mixture', name: 'Namkeen mixture', serving: '1 handful (30 g)', calories: 160, protein: 4, carbs: 14, fats: 10, fiber: 1.5, sugar: 1, saturatedFat: 3, sodium: 300, cholesterol: 0 },
  { id: 'khakhra', name: 'Khakhra', serving: '1 piece', calories: 65, protein: 2, carbs: 10, fats: 2, fiber: 2, sugar: 0, saturatedFat: 0.5, sodium: 120, cholesterol: 0 },
  { id: 'bhakarwadi', name: 'Bhakarwadi', serving: '3 pieces', calories: 150, protein: 2, carbs: 18, fats: 8, fiber: 1, sugar: 4, saturatedFat: 2, sodium: 200, cholesterol: 0 },
  { id: 'peanut-chikki', name: 'Peanut chikki', serving: '1 piece (25 g)', calories: 125, protein: 3, carbs: 15, fats: 6, fiber: 1, sugar: 10, saturatedFat: 1, sodium: 20, cholesterol: 0 },
  { id: 'til-ladoo', name: 'Til ladoo', serving: '1 ladoo', calories: 130, protein: 3, carbs: 14, fats: 7, fiber: 1.5, sugar: 10, saturatedFat: 1.5, sodium: 10, cholesterol: 0 },
  { id: 'boiled-corn', name: 'Boiled sweet corn', serving: '1 cup (150 g)', calories: 155, protein: 5, carbs: 29, fats: 2, fiber: 3, sugar: 5, saturatedFat: 0.3, sodium: 20, cholesterol: 0 },
  { id: 'sweet-potato', name: 'Boiled sweet potato', serving: '100 g', calories: 85, protein: 1.6, carbs: 20, fats: 0.1, fiber: 3, sugar: 6, saturatedFat: 0, sodium: 30, cholesterol: 0 },
  { id: 'matar-paneer', name: 'Matar paneer', serving: '1 bowl (200 g)', calories: 270, protein: 13, carbs: 14, fats: 18, fiber: 4, sugar: 5, saturatedFat: 7, sodium: 600, cholesterol: 30 },
  { id: 'paneer-butter-masala', name: 'Paneer butter masala', serving: '1 bowl (200 g)', calories: 345, protein: 14, carbs: 14, fats: 26, fiber: 2, sugar: 7, saturatedFat: 12, sodium: 700, cholesterol: 50 },
  { id: 'kadai-paneer', name: 'Kadai paneer', serving: '1 bowl (200 g)', calories: 300, protein: 14, carbs: 12, fats: 22, fiber: 3, sugar: 5, saturatedFat: 9, sodium: 650, cholesterol: 35 },
  { id: 'shahi-paneer', name: 'Shahi paneer', serving: '1 bowl (200 g)', calories: 340, protein: 13, carbs: 16, fats: 25, fiber: 2, sugar: 8, saturatedFat: 11, sodium: 600, cholesterol: 45 },
  { id: 'malai-kofta', name: 'Malai kofta', serving: '3 koftas with gravy', calories: 375, protein: 9, carbs: 26, fats: 26, fiber: 3, sugar: 7, saturatedFat: 10, sodium: 650, cholesterol: 40 },
  { id: 'aloo-matar', name: 'Aloo matar', serving: '1 bowl (200 g)', calories: 215, protein: 6, carbs: 28, fats: 9, fiber: 6, sugar: 5, saturatedFat: 1.5, sodium: 500, cholesterol: 0 },
  { id: 'aloo-jeera', name: 'Jeera aloo', serving: '1 bowl (150 g)', calories: 195, protein: 3, carbs: 28, fats: 8, fiber: 3, sugar: 1, saturatedFat: 1, sodium: 350, cholesterol: 0 },
  { id: 'dum-aloo', name: 'Dum aloo', serving: '1 bowl (200 g)', calories: 265, protein: 5, carbs: 30, fats: 14, fiber: 4, sugar: 4, saturatedFat: 3, sodium: 600, cholesterol: 0 },
  { id: 'kala-chana', name: 'Kala chana curry', serving: '1 bowl (200 g)', calories: 210, protein: 11, carbs: 28, fats: 6, fiber: 9, sugar: 3, saturatedFat: 1, sodium: 450, cholesterol: 0 },
  { id: 'lobia-curry', name: 'Lobia curry', serving: '1 bowl (200 g)', calories: 185, protein: 9, carbs: 26, fats: 5, fiber: 7, sugar: 3, saturatedFat: 1, sodium: 420, cholesterol: 0 },
  { id: 'masoor-dal', name: 'Masoor dal', serving: '1 bowl (180 g)', calories: 170, protein: 10, carbs: 24, fats: 4, fiber: 6, sugar: 2, saturatedFat: 1, sodium: 400, cholesterol: 0 },
  { id: 'toor-dal', name: 'Toor / arhar dal', serving: '1 bowl (180 g)', calories: 170, protein: 9, carbs: 24, fats: 4, fiber: 6, sugar: 2, saturatedFat: 1, sodium: 400, cholesterol: 0 },
  { id: 'chana-dal', name: 'Chana dal', serving: '1 bowl (180 g)', calories: 190, protein: 10, carbs: 26, fats: 5, fiber: 7, sugar: 2, saturatedFat: 1, sodium: 400, cholesterol: 0 },
  { id: 'urad-dal', name: 'Urad dal', serving: '1 bowl (180 g)', calories: 175, protein: 10, carbs: 22, fats: 5, fiber: 6, sugar: 2, saturatedFat: 1, sodium: 400, cholesterol: 0 },
  { id: 'rasam', name: 'Rasam', serving: '1 bowl (200 ml)', calories: 60, protein: 2, carbs: 8, fats: 2, fiber: 1, sugar: 2, saturatedFat: 0.3, sodium: 500, cholesterol: 0 },
  { id: 'avial', name: 'Avial', serving: '1 bowl (150 g)', calories: 170, protein: 3, carbs: 12, fats: 12, fiber: 4, sugar: 3, saturatedFat: 9, sodium: 350, cholesterol: 0 },
  { id: 'poriyal', name: 'Vegetable poriyal', serving: '1 bowl (100 g)', calories: 90, protein: 2, carbs: 9, fats: 5, fiber: 3, sugar: 2, saturatedFat: 3, sodium: 250, cholesterol: 0 },
  { id: 'kootu', name: 'Vegetable kootu', serving: '1 bowl (150 g)', calories: 140, protein: 6, carbs: 16, fats: 6, fiber: 4, sugar: 2, saturatedFat: 3, sodium: 350, cholesterol: 0 },
  { id: 'veg-biryani', name: 'Vegetable biryani', serving: '1 plate (300 g)', calories: 440, protein: 9, carbs: 70, fats: 14, fiber: 5, sugar: 4, saturatedFat: 4, sodium: 800, cholesterol: 0 },
  { id: 'veg-korma', name: 'Vegetable korma', serving: '1 bowl (200 g)', calories: 220, protein: 6, carbs: 18, fats: 14, fiber: 4, sugar: 5, saturatedFat: 6, sodium: 550, cholesterol: 0 },
  { id: 'sarson-saag', name: 'Sarson ka saag', serving: '1 bowl (150 g)', calories: 145, protein: 6, carbs: 10, fats: 9, fiber: 5, sugar: 2, saturatedFat: 3, sodium: 400, cholesterol: 0 },
  { id: 'gatte-sabzi', name: 'Gatte ki sabzi', serving: '1 bowl (200 g)', calories: 265, protein: 9, carbs: 26, fats: 14, fiber: 4, sugar: 3, saturatedFat: 4, sodium: 600, cholesterol: 0 },
  { id: 'dal-baati', name: 'Dal baati (1 baati with dal)', serving: '1 plate', calories: 500, protein: 14, carbs: 62, fats: 22, fiber: 8, sugar: 6, saturatedFat: 8, sodium: 700, cholesterol: 10 },
  { id: 'litti-chokha', name: 'Litti chokha', serving: '2 litti with chokha', calories: 415, protein: 12, carbs: 60, fats: 14, fiber: 8, sugar: 4, saturatedFat: 3, sodium: 650, cholesterol: 0 },
  { id: 'naan', name: 'Plain naan', serving: '1 piece (90 g)', calories: 270, protein: 8, carbs: 48, fats: 5, fiber: 2, sugar: 3, saturatedFat: 1.2, sodium: 420, cholesterol: 0 },
  { id: 'butter-naan', name: 'Butter naan', serving: '1 piece (95 g)', calories: 315, protein: 8, carbs: 48, fats: 10, fiber: 2, sugar: 3, saturatedFat: 5, sodium: 450, cholesterol: 15 },
  { id: 'tandoori-roti', name: 'Tandoori roti', serving: '1 piece (50 g)', calories: 120, protein: 4, carbs: 24, fats: 1, fiber: 3, sugar: 0.5, saturatedFat: 0.2, sodium: 200, cholesterol: 0 },
  { id: 'kulcha', name: 'Plain kulcha', serving: '1 piece', calories: 260, protein: 7, carbs: 40, fats: 8, fiber: 2, sugar: 2, saturatedFat: 2, sodium: 380, cholesterol: 0 },
  { id: 'rumali-roti', name: 'Rumali roti', serving: '1 piece', calories: 95, protein: 3, carbs: 18, fats: 1, fiber: 1, sugar: 0.5, saturatedFat: 0.2, sodium: 120, cholesterol: 0 },
  { id: 'lachha-paratha', name: 'Lachha paratha', serving: '1 piece', calories: 255, protein: 5, carbs: 32, fats: 12, fiber: 2, sugar: 1, saturatedFat: 5, sodium: 300, cholesterol: 0 },
  { id: 'chicken-65', name: 'Chicken 65', serving: '6 pieces (120 g)', calories: 280, protein: 20, carbs: 10, fats: 18, fiber: 1, sugar: 1, saturatedFat: 3, sodium: 700, cholesterol: 80 },
  { id: 'chicken-korma', name: 'Chicken korma', serving: '1 bowl (200 g)', calories: 345, protein: 22, carbs: 10, fats: 24, fiber: 2, sugar: 5, saturatedFat: 9, sodium: 650, cholesterol: 85 },
  { id: 'chicken-tikka-masala', name: 'Chicken tikka masala', serving: '1 bowl (200 g)', calories: 325, protein: 24, carbs: 12, fats: 20, fiber: 2, sugar: 6, saturatedFat: 7, sodium: 750, cholesterol: 80 },
  { id: 'palak-chicken', name: 'Palak chicken', serving: '1 bowl (200 g)', calories: 255, protein: 24, carbs: 8, fats: 14, fiber: 3, sugar: 2, saturatedFat: 3, sodium: 600, cholesterol: 75 },
  { id: 'chicken-sukka', name: 'Chicken sukka', serving: '1 bowl (150 g)', calories: 240, protein: 22, carbs: 6, fats: 14, fiber: 2, sugar: 1, saturatedFat: 3, sodium: 600, cholesterol: 75 },
  { id: 'malai-tikka', name: 'Chicken malai tikka', serving: '4 pieces', calories: 240, protein: 24, carbs: 4, fats: 14, fiber: 0, sugar: 1, saturatedFat: 6, sodium: 450, cholesterol: 90 },
  { id: 'seekh-kebab', name: 'Seekh kebab', serving: '2 pieces', calories: 250, protein: 18, carbs: 4, fats: 18, fiber: 1, sugar: 1, saturatedFat: 7, sodium: 550, cholesterol: 70 },
  { id: 'shammi-kebab', name: 'Shammi kebab', serving: '2 pieces', calories: 195, protein: 12, carbs: 10, fats: 12, fiber: 2, sugar: 1, saturatedFat: 4, sodium: 450, cholesterol: 50 },
  { id: 'rogan-josh', name: 'Mutton rogan josh', serving: '1 bowl (200 g)', calories: 370, protein: 26, carbs: 8, fats: 26, fiber: 2, sugar: 3, saturatedFat: 10, sodium: 700, cholesterol: 90 },
  { id: 'keema-matar', name: 'Keema matar', serving: '1 bowl (200 g)', calories: 325, protein: 22, carbs: 10, fats: 22, fiber: 4, sugar: 3, saturatedFat: 9, sodium: 650, cholesterol: 80 },
  { id: 'goan-fish-curry', name: 'Goan fish curry', serving: '1 bowl (200 g)', calories: 245, protein: 22, carbs: 8, fats: 14, fiber: 2, sugar: 3, saturatedFat: 6, sodium: 600, cholesterol: 60 },
  { id: 'fish-fry', name: 'Masala fish fry', serving: '1 piece (100 g)', calories: 240, protein: 20, carbs: 8, fats: 14, fiber: 0.5, sugar: 0, saturatedFat: 3, sodium: 450, cholesterol: 60 },
  { id: 'egg-dosa', name: 'Egg dosa', serving: '1 dosa', calories: 230, protein: 9, carbs: 28, fats: 9, fiber: 1, sugar: 1, saturatedFat: 2, sodium: 350, cholesterol: 185 },
  { id: 'kaju-katli', name: 'Kaju katli', serving: '2 pieces (30 g)', calories: 155, protein: 3, carbs: 18, fats: 8, fiber: 0.5, sugar: 16, saturatedFat: 1.5, sodium: 10, cholesterol: 0 },
  { id: 'soan-papdi', name: 'Soan papdi', serving: '1 piece', calories: 135, protein: 2, carbs: 18, fats: 6, fiber: 0.5, sugar: 12, saturatedFat: 3, sodium: 20, cholesterol: 0 },
  { id: 'peda', name: 'Peda', serving: '2 pieces', calories: 165, protein: 4, carbs: 24, fats: 6, fiber: 0, sugar: 22, saturatedFat: 4, sodium: 40, cholesterol: 15 },
  { id: 'gajar-halwa', name: 'Gajar halwa', serving: '1 small bowl (120 g)', calories: 265, protein: 5, carbs: 34, fats: 12, fiber: 2, sugar: 28, saturatedFat: 6, sodium: 90, cholesterol: 20 },
  { id: 'suji-halwa', name: 'Suji halwa', serving: '1 small bowl (100 g)', calories: 270, protein: 3, carbs: 38, fats: 12, fiber: 1, sugar: 22, saturatedFat: 6, sodium: 40, cholesterol: 20 },
  { id: 'moong-dal-halwa', name: 'Moong dal halwa', serving: '1 small bowl (100 g)', calories: 305, protein: 6, carbs: 34, fats: 16, fiber: 2, sugar: 20, saturatedFat: 7, sodium: 50, cholesterol: 20 },
  { id: 'motichoor-ladoo', name: 'Motichoor ladoo', serving: '1 ladoo', calories: 185, protein: 2, carbs: 26, fats: 8, fiber: 1, sugar: 20, saturatedFat: 3, sodium: 30, cholesterol: 5 },
  { id: 'shrikhand', name: 'Shrikhand', serving: '1 small bowl (100 g)', calories: 210, protein: 5, carbs: 30, fats: 8, fiber: 0, sugar: 26, saturatedFat: 5, sodium: 50, cholesterol: 20 },
  { id: 'phirni', name: 'Phirni', serving: '1 small bowl (150 g)', calories: 185, protein: 5, carbs: 28, fats: 6, fiber: 0.5, sugar: 20, saturatedFat: 3, sodium: 60, cholesterol: 15 },
  { id: 'payasam', name: 'Semiya payasam', serving: '1 small bowl (150 g)', calories: 225, protein: 4, carbs: 34, fats: 8, fiber: 0.5, sugar: 26, saturatedFat: 4, sodium: 70, cholesterol: 10 },
  { id: 'malpua', name: 'Malpua', serving: '1 piece', calories: 215, protein: 3, carbs: 28, fats: 10, fiber: 1, sugar: 16, saturatedFat: 3, sodium: 60, cholesterol: 20 },
  { id: 'sandesh', name: 'Sandesh', serving: '2 pieces', calories: 155, protein: 5, carbs: 20, fats: 6, fiber: 0, sugar: 18, saturatedFat: 3, sodium: 40, cholesterol: 15 },
  { id: 'rabri', name: 'Rabri', serving: '1 small bowl (100 g)', calories: 230, protein: 6, carbs: 24, fats: 12, fiber: 0, sugar: 22, saturatedFat: 7, sodium: 80, cholesterol: 30 },
  { id: 'kulfi', name: 'Kulfi', serving: '1 piece (80 g)', calories: 195, protein: 4, carbs: 22, fats: 10, fiber: 0, sugar: 18, saturatedFat: 6, sodium: 50, cholesterol: 20 },
  { id: 'imarti', name: 'Imarti', serving: '1 piece', calories: 200, protein: 2, carbs: 30, fats: 8, fiber: 0.5, sugar: 24, saturatedFat: 2, sodium: 40, cholesterol: 0 },
  { id: 'kalakand', name: 'Kalakand', serving: '1 piece (40 g)', calories: 170, protein: 5, carbs: 20, fats: 8, fiber: 0, sugar: 18, saturatedFat: 4, sodium: 40, cholesterol: 20 },
  { id: 'modak', name: 'Modak', serving: '1 piece', calories: 150, protein: 2, carbs: 24, fats: 5, fiber: 1, sugar: 12, saturatedFat: 3, sodium: 20, cholesterol: 0 },
  { id: 'mysore-pak', name: 'Mysore pak', serving: '1 piece (30 g)', calories: 205, protein: 2, carbs: 18, fats: 14, fiber: 0.5, sugar: 12, saturatedFat: 6, sodium: 20, cholesterol: 0 },
  { id: 'dates', name: 'Dates (khajoor)', serving: '3 pieces (24 g)', calories: 75, protein: 0.6, carbs: 18, fats: 0.1, fiber: 1.6, sugar: 16, saturatedFat: 0, sodium: 1, cholesterol: 0 },
  { id: 'walnuts', name: 'Walnuts (akhrot)', serving: '5 halves (15 g)', calories: 105, protein: 2.3, carbs: 2, fats: 10, fiber: 1, sugar: 0.3, saturatedFat: 1, sodium: 1, cholesterol: 0 },
  { id: 'cashews', name: 'Cashews (kaju)', serving: '10 pieces (15 g)', calories: 90, protein: 2.7, carbs: 4.5, fats: 7, fiber: 0.5, sugar: 1, saturatedFat: 1.3, sodium: 3, cholesterol: 0 },
  { id: 'mango-lassi', name: 'Mango lassi', serving: '1 glass (250 ml)', calories: 220, protein: 6, carbs: 40, fats: 4, fiber: 1, sugar: 36, saturatedFat: 2.5, sodium: 80, cholesterol: 12 },
  { id: 'salted-lassi', name: 'Salted lassi', serving: '1 glass (250 ml)', calories: 100, protein: 6, carbs: 10, fats: 4, fiber: 0, sugar: 9, saturatedFat: 2.5, sodium: 380, cholesterol: 12 },
  { id: 'jaljeera', name: 'Jaljeera', serving: '1 glass (250 ml)', calories: 35, protein: 0.5, carbs: 8, fats: 0, fiber: 0.5, sugar: 6, saturatedFat: 0, sodium: 700, cholesterol: 0 },
  { id: 'nimbu-pani', name: 'Nimbu pani (sweet)', serving: '1 glass (250 ml)', calories: 50, protein: 0, carbs: 12, fats: 0, fiber: 0, sugar: 11, saturatedFat: 0, sodium: 200, cholesterol: 0 },
  { id: 'thandai', name: 'Thandai', serving: '1 glass (250 ml)', calories: 225, protein: 6, carbs: 28, fats: 10, fiber: 1, sugar: 24, saturatedFat: 3, sodium: 80, cholesterol: 12 },
  { id: 'badam-milk', name: 'Badam milk', serving: '1 glass (250 ml)', calories: 210, protein: 8, carbs: 26, fats: 8, fiber: 1, sugar: 24, saturatedFat: 3, sodium: 120, cholesterol: 15 },
  { id: 'sugarcane-juice', name: 'Sugarcane juice', serving: '1 glass (250 ml)', calories: 180, protein: 0, carbs: 45, fats: 0, fiber: 0, sugar: 42, saturatedFat: 0, sodium: 20, cholesterol: 0 },
  { id: 'aam-panna', name: 'Aam panna', serving: '1 glass (250 ml)', calories: 95, protein: 0, carbs: 24, fats: 0, fiber: 0, sugar: 22, saturatedFat: 0, sodium: 300, cholesterol: 0 },
  { id: 'haldi-doodh', name: 'Haldi doodh (turmeric milk)', serving: '1 cup (200 ml)', calories: 110, protein: 6, carbs: 10, fats: 5, fiber: 0, sugar: 10, saturatedFat: 3, sodium: 90, cholesterol: 15 },
  { id: 'masala-chai', name: 'Masala chai with sugar', serving: '1 cup (150 ml)', calories: 85, protein: 2, carbs: 12, fats: 3, fiber: 0, sugar: 11, saturatedFat: 1.8, sodium: 40, cholesterol: 8 },
  { id: 'black-coffee', name: 'Black coffee', serving: '1 cup (200 ml)', calories: 1, protein: 0.3, carbs: 0, fats: 0, fiber: 0, sugar: 0, saturatedFat: 0, sodium: 5, cholesterol: 0 },
  { id: 'raita', name: 'Boondi / vegetable raita', serving: '1 small bowl (100 g)', calories: 65, protein: 3, carbs: 7, fats: 3, fiber: 0.5, sugar: 5, saturatedFat: 1.8, sodium: 250, cholesterol: 8 },
  { id: 'papad-roasted', name: 'Roasted papad', serving: '1 piece', calories: 25, protein: 2, carbs: 4, fats: 0.3, fiber: 1, sugar: 0, saturatedFat: 0, sodium: 250, cholesterol: 0 },
  { id: 'papad-fried', name: 'Fried papad', serving: '1 piece', calories: 60, protein: 2, carbs: 4, fats: 4, fiber: 1, sugar: 0, saturatedFat: 1, sodium: 260, cholesterol: 0 },
  { id: 'coconut-chutney', name: 'Coconut chutney', serving: '2 tbsp (30 g)', calories: 60, protein: 1, carbs: 3, fats: 5, fiber: 1.5, sugar: 1, saturatedFat: 4, sodium: 100, cholesterol: 0 },
  { id: 'green-chutney', name: 'Green chutney (mint / coriander)', serving: '1 tbsp (15 g)', calories: 5, protein: 0.3, carbs: 1, fats: 0.1, fiber: 0.4, sugar: 0.3, saturatedFat: 0, sodium: 60, cholesterol: 0 },
  { id: 'ghee', name: 'Ghee', serving: '1 tsp (5 g)', calories: 45, protein: 0, carbs: 0, fats: 5, fiber: 0, sugar: 0, saturatedFat: 3, sodium: 0, cholesterol: 12 },
  { id: 'butter', name: 'Butter', serving: '1 tsp (5 g)', calories: 35, protein: 0, carbs: 0, fats: 4, fiber: 0, sugar: 0, saturatedFat: 2.5, sodium: 35, cholesterol: 10 },
  { id: 'boiled-chana', name: 'Boiled chana (chickpeas)', serving: '1 bowl (100 g)', calories: 170, protein: 9, carbs: 27, fats: 3, fiber: 8, sugar: 5, saturatedFat: 0.5, sodium: 10, cholesterol: 0 },
  { id: 'paneer-tikka', name: 'Paneer tikka', serving: '4 pieces (100 g)', calories: 240, protein: 14, carbs: 6, fats: 18, fiber: 1, sugar: 2, saturatedFat: 8, sodium: 450, cholesterol: 40 },
  { id: 'soya-chaap', name: 'Soya chaap curry', serving: '1 bowl (200 g)', calories: 220, protein: 14, carbs: 14, fats: 12, fiber: 4, sugar: 3, saturatedFat: 2, sodium: 600, cholesterol: 0 },
  { id: 'veg-sandwich', name: 'Veg sandwich (grilled)', serving: '1 sandwich', calories: 260, protein: 8, carbs: 34, fats: 10, fiber: 3, sugar: 4, saturatedFat: 3, sodium: 550, cholesterol: 10 },
  { id: 'brown-bread', name: 'Brown bread slice', serving: '1 slice (30 g)', calories: 75, protein: 3, carbs: 13, fats: 1, fiber: 2, sugar: 2, saturatedFat: 0.2, sodium: 140, cholesterol: 0 },
  { id: 'pomegranate', name: 'Pomegranate', serving: '1 cup (150 g)', calories: 130, protein: 2.5, carbs: 25, fats: 2, fiber: 6, sugar: 20, saturatedFat: 0.2, sodium: 5, cholesterol: 0 },
  { id: 'guava', name: 'Guava', serving: '1 medium (100 g)', calories: 75, protein: 2.6, carbs: 14, fats: 1, fiber: 5, sugar: 9, saturatedFat: 0.3, sodium: 2, cholesterol: 0 },
  { id: 'watermelon', name: 'Watermelon', serving: '1 bowl (150 g)', calories: 50, protein: 1, carbs: 11, fats: 0.2, fiber: 0.6, sugar: 9, saturatedFat: 0, sodium: 2, cholesterol: 0 },
  { id: 'grapes', name: 'Grapes', serving: '1 cup (150 g)', calories: 115, protein: 1, carbs: 27, fats: 0.2, fiber: 1.4, sugar: 23, saturatedFat: 0.1, sodium: 3, cholesterol: 0 },
  { id: 'chikoo', name: 'Chikoo (sapota)', serving: '1 medium (100 g)', calories: 90, protein: 0.4, carbs: 20, fats: 1, fiber: 5, sugar: 14, saturatedFat: 0.2, sodium: 12, cholesterol: 0 },
  { id: 'cucumber', name: 'Cucumber', serving: '1 medium (150 g)', calories: 25, protein: 1, carbs: 5, fats: 0.2, fiber: 1, sugar: 3, saturatedFat: 0, sodium: 3, cholesterol: 0 },
  { id: 'kachumber', name: 'Kachumber salad', serving: '1 bowl (100 g)', calories: 35, protein: 1, carbs: 7, fats: 0.2, fiber: 2, sugar: 4, saturatedFat: 0, sodium: 150, cholesterol: 0 },
  // Chhattisgarhi foods: home-style estimates; recipes and portions vary a lot.
  { id: 'cg-chila', name: 'Chila, rice flour crepe (Chhattisgarhi)', serving: '2 pieces', calories: 230, protein: 4, carbs: 40, fats: 6, fiber: 2, sugar: 1, saturatedFat: 1, sodium: 300, cholesterol: 0 },
  { id: 'cg-faraa', name: 'Faraa, steamed rice dumplings (Chhattisgarhi)', serving: '4 pieces (120 g)', calories: 205, protein: 5, carbs: 40, fats: 3, fiber: 2, sugar: 1, saturatedFat: 0.5, sodium: 300, cholesterol: 0 },
  { id: 'cg-chousela', name: 'Chousela, rice flour puri (Chhattisgarhi)', serving: '2 pieces', calories: 230, protein: 3, carbs: 32, fats: 10, fiber: 1, sugar: 0.5, saturatedFat: 2, sodium: 200, cholesterol: 0 },
  { id: 'cg-angakar-roti', name: 'Angakar roti (Chhattisgarhi)', serving: '1 medium', calories: 140, protein: 3, carbs: 30, fats: 1, fiber: 1.5, sugar: 0, saturatedFat: 0.2, sodium: 100, cholesterol: 0 },
  { id: 'cg-khurmi', name: 'Khurmi / Thethri (Chhattisgarhi)', serving: '2 pieces (40 g)', calories: 195, protein: 3, carbs: 26, fats: 9, fiber: 1, sugar: 10, saturatedFat: 2, sodium: 30, cholesterol: 0 },
  { id: 'cg-dehrori', name: 'Dehrori, sweet rice and curd (Chhattisgarhi)', serving: '1 piece (50 g)', calories: 155, protein: 3, carbs: 22, fats: 6, fiber: 0.5, sugar: 12, saturatedFat: 2, sodium: 50, cholesterol: 0 },
  { id: 'cg-bafauri', name: 'Bafauri, steamed chana dal dumplings (Chhattisgarhi)', serving: '3 pieces (100 g)', calories: 160, protein: 9, carbs: 24, fats: 3, fiber: 5, sugar: 1, saturatedFat: 0.5, sodium: 350, cholesterol: 0 },
  { id: 'cg-bara', name: 'Bara, urad dal fritters (Chhattisgarhi)', serving: '3 pieces', calories: 210, protein: 8, carbs: 18, fats: 12, fiber: 3, sugar: 0.5, saturatedFat: 2, sodium: 350, cholesterol: 0 },
  { id: 'cg-muthia', name: 'Muthia, steamed dumplings (Chhattisgarhi)', serving: '3 pieces', calories: 145, protein: 5, carbs: 22, fats: 4, fiber: 3, sugar: 1, saturatedFat: 0.8, sodium: 350, cholesterol: 0 },
  { id: 'cg-aamat', name: 'Aamat, mixed vegetable curry (Chhattisgarhi)', serving: '1 bowl (200 g)', calories: 145, protein: 4, carbs: 16, fats: 7, fiber: 5, sugar: 4, saturatedFat: 1.5, sodium: 450, cholesterol: 0 },
  { id: 'cg-bore-baasi', name: 'Bore baasi, soaked rice (Chhattisgarhi)', serving: '1 bowl (250 g)', calories: 160, protein: 3, carbs: 36, fats: 0.5, fiber: 1, sugar: 0.5, saturatedFat: 0.1, sodium: 250, cholesterol: 0 },
  { id: 'cg-lal-bhaji', name: 'Lal bhaji, red amaranth greens (Chhattisgarhi)', serving: '1 bowl (150 g)', calories: 85, protein: 3, carbs: 7, fats: 5, fiber: 3, sugar: 1, saturatedFat: 1, sodium: 300, cholesterol: 0 },
  { id: 'cg-chench-bhaji', name: 'Chench bhaji, leafy greens sabzi (Chhattisgarhi)', serving: '1 bowl (150 g)', calories: 80, protein: 3, carbs: 6, fats: 5, fiber: 3, sugar: 1, saturatedFat: 1, sodium: 300, cholesterol: 0 },
  { id: 'cg-kohda-sabzi', name: 'Kohda (pumpkin) sabzi (Chhattisgarhi)', serving: '1 bowl (150 g)', calories: 100, protein: 2, carbs: 12, fats: 5, fiber: 2, sugar: 6, saturatedFat: 1, sodium: 300, cholesterol: 0 },
  { id: 'cg-karil', name: 'Karil, bamboo shoot curry (Chhattisgarhi)', serving: '1 bowl (150 g)', calories: 90, protein: 3, carbs: 6, fats: 6, fiber: 3, sugar: 1, saturatedFat: 1, sodium: 350, cholesterol: 0 },
  { id: 'cg-dubki-kadhi', name: 'Dubki kadhi (Chhattisgarhi)', serving: '1 bowl (200 g)', calories: 200, protein: 9, carbs: 18, fats: 10, fiber: 3, sugar: 3, saturatedFat: 3, sodium: 600, cholesterol: 5 },
  { id: 'cg-kadhi-bori', name: 'Kadhi bori (Chhattisgarhi)', serving: '1 bowl (200 g)', calories: 195, protein: 8, carbs: 20, fats: 9, fiber: 3, sugar: 3, saturatedFat: 2.5, sodium: 580, cholesterol: 5 },
  { id: 'cg-pidiya', name: 'Pidiya, sweet steamed rice dumplings (Chhattisgarhi)', serving: '3 pieces', calories: 170, protein: 3, carbs: 30, fats: 4, fiber: 1, sugar: 10, saturatedFat: 1, sodium: 30, cholesterol: 0 },
  { id: 'cg-gulgula', name: 'Gulgula, sweet fritters (Chhattisgarhi)', serving: '3 pieces', calories: 220, protein: 3, carbs: 30, fats: 10, fiber: 1, sugar: 14, saturatedFat: 1.5, sodium: 60, cholesterol: 0 },
  { id: 'cg-chana-gur', name: 'Roasted chana with gur (Chhattisgarhi)', serving: '1 handful (30 g)', calories: 110, protein: 5, carbs: 18, fats: 2, fiber: 3, sugar: 8, saturatedFat: 0.3, sodium: 10, cholesterol: 0 },
  { id: 'cg-kutki-khichdi', name: 'Kodo-kutki millet khichdi (Chhattisgarhi)', serving: '1 bowl (250 g)', calories: 215, protein: 6, carbs: 36, fats: 5, fiber: 4, sugar: 2, saturatedFat: 1, sodium: 450, cholesterol: 0 },
  { id: 'cg-thali', name: 'Rice, dal and bhaji plate (Chhattisgarhi)', serving: '1 plate (400 g)', calories: 505, protein: 14, carbs: 85, fats: 12, fiber: 10, sugar: 5, saturatedFat: 3, sodium: 900, cholesterol: 0 },
];

// Built-in foods plus the big Indian list; names already in the base list are skipped.
const ALL_FOODS: Food[] = (() => {
  const seen = new Set(FOOD_LIBRARY.map((f) => f.name.toLowerCase()));
  return [...FOOD_LIBRARY, ...INDIAN_FOODS.filter((f) => !seen.has(f.name.toLowerCase()))];
})();

const FAVS_KEY = '@fittrack_ai_fav_foods_v1';
const RECENTS_KEY = '@fittrack_ai_recent_foods_v1';
type FoodFilter = 'all' | 'veg' | 'nonveg' | 'protein' | 'fav' | 'recent';
const FOOD_FILTERS: { id: FoodFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'veg', label: '🟢 Veg' },
  { id: 'nonveg', label: '🔴 Non-veg' },
  { id: 'protein', label: '💪 High protein' },
  { id: 'fav', label: '★ Favourites' },
  { id: 'recent', label: '🕘 Recent' },
];

const MEALS: Meal[] = ['Breakfast', 'Lunch', 'Dinner', 'Snacks', 'Pre-workout', 'Post-workout'];

/** Sensible starting meal for the time of day. */
function defaultMealForNow(): Meal {
  const h = new Date().getHours();
  if (h < 11) return 'Breakfast';
  if (h < 15) return 'Lunch';
  if (h < 19) return 'Snacks';
  return 'Dinner';
}

function getLocalDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}

function makeId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function numberText(value: number | string | null | undefined) {
  const numericValue = Number(value ?? 0);

  if (!Number.isFinite(numericValue)) {
    return '0';
  }

  return Number(numericValue.toFixed(1)).toString();
}

function NutritionScreen() {
  const [entries, setEntries] = useState<FoodEntry[]>([]);
  const [targets, setTargets] = useState<NutritionTargets>(DEFAULT_TARGETS);
  const [selectedMeal, setSelectedMeal] = useState<Meal>(defaultMealForNow);
  const [selectedFood, setSelectedFood] = useState<Food | null>(null);

  const [search, setSearch] = useState('');
  const [foodFilter, setFoodFilter] = useState<FoodFilter>('all');
  const [favIds, setFavIds] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>([]);

  useEffect(() => {
    AsyncStorage.getItem(FAVS_KEY).then((v) => { if (v) setFavIds(JSON.parse(v)); }).catch(() => {});
    AsyncStorage.getItem(RECENTS_KEY).then((v) => { if (v) setRecentIds(JSON.parse(v)); }).catch(() => {});
  }, []);

  function toggleFav(id: string) {
    setFavIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev];
      AsyncStorage.setItem(FAVS_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }

  function rememberRecent(id: string) {
    setRecentIds((prev) => {
      const next = [id, ...prev.filter((x) => x !== id)].slice(0, 30);
      AsyncStorage.setItem(RECENTS_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }
  const [quantity, setQuantity] = useState('1');

  const [showCustom, setShowCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customCalories, setCustomCalories] = useState('');
  const [customProtein, setCustomProtein] = useState('');
  const [customCarbs, setCustomCarbs] = useState('');
  const [customFats, setCustomFats] = useState('');
  const [customFiber, setCustomFiber] = useState('');
  const [customSugar, setCustomSugar] = useState('');
  const [customSaturatedFat, setCustomSaturatedFat] = useState('');
  const [customSodium, setCustomSodium] = useState('');
  const [customCholesterol, setCustomCholesterol] = useState('');

  const [date, setDate] = useState(getLocalDate());
  const [loaded, setLoaded] = useState(false);
  const [saveStatus, setSaveStatus] = useState('Loading food log...');
  const [waterAmount, setWaterAmount] = useState(0);
  const [waterGoal, setWaterGoal] = useState(3000);
  const [recipeName, setRecipeName] = useState('');
  const [recipeServings, setRecipeServings] = useState('2');
  const [recipeSearch, setRecipeSearch] = useState('');
  const [recipeSelectedFood, setRecipeSelectedFood] = useState<Food | null>(null);
  const [recipeIngredientQuantity, setRecipeIngredientQuantity] = useState('1');
  const [recipeIngredients, setRecipeIngredients] = useState<RecipeIngredient[]>([]);
  const [savedRecipes, setSavedRecipes] = useState<SavedRecipe[]>([]);

  // AI food photo scanner
  const [scanImage, setScanImage] = useState<string | null>(null);
  const [scannedFoods, setScannedFoods] = useState<ScannedFood[]>([]);
  const [scanLoading, setScanLoading] = useState(false);
  const [scanError, setScanError] = useState('');
  const [scanNotes, setScanNotes] = useState('');
  const [scanMeal, setScanMeal] = useState<Meal>('Lunch');
  const [scanProvider, setScanProvider] = useState<'gemini' | 'openai'>('gemini');
  // "Tell the scanner what it is": typed before a scan, or as a correction after one.
  const [scanHint, setScanHint] = useState('');
  const [scanCorrection, setScanCorrection] = useState('');
  const lastScanImage = useRef<{ base64: string; mimeType: string } | null>(null);

  useEffect(() => {
    AsyncStorage.getItem('@fittrack_ai_food_scan_provider_v1')
      .then((saved) => { if (saved === 'gemini' || saved === 'openai') setScanProvider(saved); })
      .catch((error) => console.error('Could not load food scanner provider:', error));
  }, []);

  async function chooseScanProvider(provider: 'gemini' | 'openai') {
    setScanProvider(provider);
    try { await AsyncStorage.setItem('@fittrack_ai_food_scan_provider_v1', provider); }
    catch (error) { console.error('Could not save food scanner provider:', error); }
  }

  
async function pickFoodImage(source: 'camera' | 'library') {
  setScanError('');

  try {
    let result: ImagePicker.ImagePickerResult;

    if (source === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();

      if (!permission.granted) {
        setScanError(
          'Camera permission is required. You can choose a photo from your library instead.'
        );
        return;
      }

      result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 1,
        base64: false,
      });
    } else {
      result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
        base64: false,
      });
    }

    if (result.canceled || !result.assets?.[0]) return;

    const asset = result.assets[0];

    setScanImage(asset.uri);
    setScannedFoods([]);
    setScanNotes('');
    setScanLoading(true);

    // Convert the selected image to a smaller JPEG before uploading.
    const compressed = await ImageManipulator.manipulateAsync(
      asset.uri,
      [{ resize: { width: 1280 } }],
      {
        compress: 0.65,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: true,
      }
    );

    if (!compressed.base64) {
      throw new Error('Could not process this photo. Please select a JPEG image.');
    }

    lastScanImage.current = { base64: compressed.base64, mimeType: 'image/jpeg' };
    setScanCorrection('');
    await analyzeFoodImage(compressed.base64, 'image/jpeg', scanHint.trim());
  } catch (error) {
    console.error('Could not process food image:', error);
    setScanError(
      error instanceof Error
        ? error.message
        : 'Could not process this image. Try a JPEG photo.'
    );
  } finally {
    setScanLoading(false);
  }
}

  async function analyzeFoodImage(imageBase64: string, mimeType: string, userHint = '') {
    setScanLoading(true);
    setScanError('');
    try {
      // Use the deployed backend when no EXPO_PUBLIC_FITTRACK_API_URL is baked into the app.
      // The default must not be localhost because localhost on an Android phone is the phone itself.
      const configuredApiUrl = process.env.EXPO_PUBLIC_FITTRACK_API_URL;
      const apiUrl = (configuredApiUrl || 'https://fittrack-ai-backend-ten.vercel.app').replace(/\/+$/, '');
      const requestUrl = `${apiUrl}/api/analyze-food`;

      console.log('[Food Scanner] API base URL:', apiUrl);
      console.log('[Food Scanner] Request URL:', requestUrl);

      const response = await fetch(requestUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64,
          mimeType,
          provider: scanProvider,
          // What the user says the food is. Empty when they didn't tell us.
          ...(userHint ? { userHint, foodName: userHint } : {}),
        }),
      });

      // Read the response body only once so we can log and parse the same text.
      const responseText = await response.text();
      console.log('[Food Scanner] HTTP status:', response.status);
      console.log('[Food Scanner] Response URL:', response.url);
      console.log('[Food Scanner] Response body:', responseText.slice(0, 1200));

      let data: FoodScanResponse;
      try {
        data = responseText ? JSON.parse(responseText) as FoodScanResponse : {};
      } catch {
        throw new Error(
          `Food API returned an invalid response (HTTP ${response.status}). Request: ${requestUrl}. Response: ${responseText.slice(0, 250) || '(empty)'}`
        );
      }
      if (!response.ok) {
        console.error('Food API error:', response.status, data, 'URL:', requestUrl);
        throw new Error(data.error || `Food analysis failed (HTTP ${response.status}) at ${requestUrl}.`);
      }
      const analysis = (data as any).result ?? data;

if (!Array.isArray(analysis.foods) || analysis.foods.length === 0) {
  setScanNotes(
    analysis.notes ||
      'No food items were detected. Try a clearer photo showing the food.'
  );
  setScannedFoods([]);
  return;
}
      const normalized = analysis.foods.map((food: any, index: number) => ({
        id: food.id || makeId() + `-${index}`,
        name: String(food.name || `Food ${index + 1}`),
        serving: food.serving || '1 estimated serving',
        quantity: Number.isFinite(Number(food.quantity)) && Number(food.quantity) > 0 ? Number(food.quantity) : 1,
        calories: Math.max(0, Number(food.calories) || 0),
        protein: Math.max(0, Number(food.protein) || 0),
        carbs: Math.max(0, Number(food.carbs) || 0),
        fats: Math.max(0, Number(food.fats) || 0),
        fiber: Math.max(0, Number(food.fiber) || 0),
        sugar: Math.max(0, Number(food.sugar) || 0),
        saturatedFat: Math.max(0, Number(food.saturatedFat) || 0),
        sodium: Math.max(0, Number(food.sodium) || 0),
        cholesterol: Math.max(0, Number(food.cholesterol) || 0),
      }));
      setScannedFoods(normalized);

      const hintWords = userHint.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);
      const usedHint =
        hintWords.length === 0 ||
        normalized.some((f: ScannedFood) => hintWords.some((w) => f.name.toLowerCase().includes(w)));

      setScanNotes(
        userHint && !usedHint
          ? `You said this is "${userHint}", but the scanner's answer doesn't mention it, so the scanner service may not support corrections yet. Edit the name and values below before adding.`
          : analysis.notes || 'Nutrition values are estimates. Review them before adding to your log.',
      );
    } catch (error) {
      console.error('Food analysis failed:', error);
      setScanError(error instanceof Error ? error.message : 'Food analysis failed. Check that the backend is running.');
    } finally {
      setScanLoading(false);
    }
  }

  async function reanalyzeWithCorrection() {
    const hint = scanCorrection.trim();
    const image = lastScanImage.current;

    if (!hint) {
      setScanError('Type what the food is first, for example "paneer butter masala".');
      return;
    }
    if (!image) {
      setScanError('Take or choose the photo again, then add what the food is.');
      return;
    }

    setScanHint(hint);
    setScannedFoods([]);
    setScanNotes('');
    await analyzeFoodImage(image.base64, image.mimeType, hint);
  }

  function updateScannedFood(id: string, field: keyof ScannedFood, value: string) {
    setScannedFoods((previous) => previous.map((food) => {
      if (food.id !== id) return food;
      if (field === 'name' || field === 'serving') return { ...food, [field]: value };
      const numeric = Number(value);
      return { ...food, [field]: Number.isFinite(numeric) && numeric >= 0 ? numeric : 0 };
    }));
  }

  function addScannedFoodsToLog() {
    if (scannedFoods.length === 0) {
      setScanError('Scan a food photo first.');
      return;
    }
    const newEntries: FoodEntry[] = scannedFoods.map((food) => ({
      id: makeId(),
      entryId: makeId(),
      name: food.name.trim() || 'Scanned food',
      serving: food.serving || '1 estimated serving',
      calories: Math.max(0, Number(food.calories) || 0),
      protein: Math.max(0, Number(food.protein) || 0),
      carbs: Math.max(0, Number(food.carbs) || 0),
      fats: Math.max(0, Number(food.fats) || 0),
      fiber: Math.max(0, Number(food.fiber) || 0),
      sugar: Math.max(0, Number(food.sugar) || 0),
      saturatedFat: Math.max(0, Number(food.saturatedFat) || 0),
      sodium: Math.max(0, Number(food.sodium) || 0),
      cholesterol: Math.max(0, Number(food.cholesterol) || 0),
      date,
      meal: scanMeal,
      quantity: Math.max(0.1, Number(food.quantity) || 1),
    }));
    setEntries((previous) => [...newEntries, ...previous]);
    setScannedFoods([]);
    setScanImage(null);
    setScanNotes('');
    setScanError('');
    if (Platform.OS === 'web') window.alert(`Added ${newEntries.length} scanned food item(s) to ${scanMeal}.`);
    else Alert.alert('Foods added', `Added ${newEntries.length} scanned food item(s) to ${scanMeal}.`);
  }

  useEffect(() => {
    AsyncStorage.getItem(RECIPES_STORAGE_KEY)
      .then((saved) => { if (saved) { const parsed = JSON.parse(saved); if (Array.isArray(parsed)) setSavedRecipes(parsed); } })
      .catch((error) => console.error('Could not load saved recipes:', error));
  }, []);

  async function persistRecipes(next: SavedRecipe[]) {
    setSavedRecipes(next);
    try { await AsyncStorage.setItem(RECIPES_STORAGE_KEY, JSON.stringify(next)); }
    catch (error) { console.error('Could not save recipes:', error); Alert.alert('Recipes', 'Could not save recipes on this device.'); }
  }

  function addRecipeIngredient() {
    if (!recipeSelectedFood) { Alert.alert('Choose an ingredient', 'Search and select a food first.'); return; }
    const amount = Number(recipeIngredientQuantity);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100) { Alert.alert('Invalid quantity', 'Enter a quantity between 0 and 100 servings.'); return; }
    setRecipeIngredients((prev) => [...prev, { food: recipeSelectedFood, quantity: amount }]);
    setRecipeSelectedFood(null); setRecipeSearch(''); setRecipeIngredientQuantity('1');
  }

  function recipeNutrition(recipe: SavedRecipe | { ingredients: RecipeIngredient[] }, servings = 1) {
    const totals = recipe.ingredients.reduce((sum, item) => ({
      calories: sum.calories + item.food.calories * item.quantity,
      protein: sum.protein + item.food.protein * item.quantity,
      carbs: sum.carbs + item.food.carbs * item.quantity,
      fats: sum.fats + item.food.fats * item.quantity,
      fiber: sum.fiber + item.food.fiber * item.quantity,
      sugar: sum.sugar + item.food.sugar * item.quantity,
      saturatedFat: sum.saturatedFat + item.food.saturatedFat * item.quantity,
      sodium: sum.sodium + item.food.sodium * item.quantity,
      cholesterol: sum.cholesterol + item.food.cholesterol * item.quantity,
    }), { calories: 0, protein: 0, carbs: 0, fats: 0, fiber: 0, sugar: 0, saturatedFat: 0, sodium: 0, cholesterol: 0 });
    return Object.fromEntries(Object.entries(totals).map(([key, value]) => [key, value / servings])) as Omit<Food, 'id' | 'name' | 'serving'>;
  }

  async function saveRecipe() {
    const name = recipeName.trim(); const servings = Number(recipeServings);
    if (!name || recipeIngredients.length === 0) { Alert.alert('Recipe incomplete', 'Enter a recipe name and add at least one ingredient.'); return; }
    if (!Number.isFinite(servings) || servings < 1 || servings > 100) { Alert.alert('Invalid servings', 'Enter 1 to 100 servings.'); return; }
    const recipe: SavedRecipe = { id: makeId(), name, servings, ingredients: recipeIngredients };
    await persistRecipes([recipe, ...savedRecipes]);
    setRecipeName(''); setRecipeServings('2'); setRecipeIngredients([]); setRecipeSearch(''); setRecipeSelectedFood(null);
  }

  function logRecipe(recipe: SavedRecipe) {
    const nutrition = recipeNutrition(recipe, recipe.servings);
    const entry: FoodEntry = { id: recipe.id, entryId: makeId(), name: recipe.name, serving: '1 serving (homemade recipe estimate)', ...nutrition, date, meal: selectedMeal, quantity: 1 };
    setEntries((prev) => [entry, ...prev]);
    if (Platform.OS === 'web') window.alert(`${recipe.name} added to ${selectedMeal}.`);
    else Alert.alert('Recipe added', `${recipe.name} added to ${selectedMeal}.`);
  }

  // Load previously saved food entries.
  useEffect(() => {
    let active = true;

    async function loadEntries() {
      try {
        const saved = await AsyncStorage.getItem(STORAGE_KEY);

        if (saved && active) {
          const parsed = JSON.parse(saved);

          if (Array.isArray(parsed)) {
            setEntries(parsed);
          }
        }

        if (active) {
          setSaveStatus('Food log loaded');
        }
      } catch (error) {
        console.error('Could not load food log:', error);

        if (active) {
          setSaveStatus('Could not load saved food');
          Alert.alert(
            'Nutrition',
            'Could not load your saved food entries.',
          );
        }
      } finally {
        if (active) {
          setLoaded(true);
        }
      }
    }

    void loadEntries();

    return () => {
      active = false;
    };
  }, []);

  // Save the complete food history automatically.
  useEffect(() => {
    if (!loaded) return;

    let cancelled = false;

    const timer = setTimeout(async () => {
      try {
        await AsyncStorage.setItem(
          STORAGE_KEY,
          JSON.stringify(entries),
        );

        if (!cancelled) {
          setSaveStatus('All food entries saved on this device');
        }
      } catch (error) {
        console.error('Could not save food log:', error);

        if (!cancelled) {
          setSaveStatus('Could not save food entries');
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [entries, loaded]);

  // Refresh the date and load the latest nutrition targets whenever
  // the Nutrition tab is opened or the user returns from Profile.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      setDate(getLocalDate());

      async function loadProfileTargets() {
        try {
          const savedProfile = await AsyncStorage.getItem(PROFILE_STORAGE_KEY);
          if (!active) return;

          if (!savedProfile) {
            setTargets(DEFAULT_TARGETS);
            return;
          }

          const profile = JSON.parse(savedProfile) as SavedProfileTargets;
          setTargets({
            calories: getPositiveTarget(profile.calories, DEFAULT_TARGETS.calories),
            protein: getPositiveTarget(profile.protein, DEFAULT_TARGETS.protein),
            carbs: getPositiveTarget(profile.carbs, DEFAULT_TARGETS.carbs),
            fats: getPositiveTarget(profile.fats, DEFAULT_TARGETS.fats),
          });
        } catch (error) {
          console.error('Could not load profile nutrition targets:', error);
          if (active) setTargets(DEFAULT_TARGETS);
        }
      }

      void loadProfileTargets();

      return () => {
        active = false;
      };
    }, []),
  );

  // Water tracking is always for the current day, even when browsing food history.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      async function loadWater() {
        try {
          const saved = await AsyncStorage.getItem(WATER_STORAGE_KEY);
          if (!active) return;
          if (saved) {
            const parsed = JSON.parse(saved) as { date?: string; amount?: number; goal?: number };
            const goal = Number.isFinite(parsed.goal) && Number(parsed.goal) > 0 ? Number(parsed.goal) : 3000;
            if (parsed.date === getLocalDate()) {
              setWaterAmount(Number.isFinite(parsed.amount) ? Math.max(0, Number(parsed.amount)) : 0);
              setWaterGoal(goal);
            } else {
              setWaterAmount(0);
              setWaterGoal(goal);
              await AsyncStorage.setItem(WATER_STORAGE_KEY, JSON.stringify({ date: getLocalDate(), amount: 0, goal }));
            }
          } else {
            setWaterAmount(0);
            setWaterGoal(3000);
          }
        } catch (error) {
          console.error('Could not load water tracker:', error);
        }
      }
      void loadWater();
      return () => { active = false; };
    }, []),
  );

  async function saveWater(amount: number, goal: number) {
    const safeAmount = Math.max(0, Math.min(20000, amount));
    const safeGoal = Math.max(500, Math.min(10000, goal));
    setWaterAmount(safeAmount);
    setWaterGoal(safeGoal);
    try {
      await AsyncStorage.setItem(WATER_STORAGE_KEY, JSON.stringify({ date: getLocalDate(), amount: safeAmount, goal: safeGoal }));
      // Also remember it per day, so the weekly hydration view has history.
      void recordWaterDay(getLocalDate(), safeAmount, safeGoal);
    } catch (error) {
      console.error('Could not save water tracker:', error);
      Alert.alert('Water tracker', 'Could not save your water intake. Please try again.');
    }
  }

  const todayEntries = useMemo(
    () => entries.filter((entry) => entry.date === date),
    [entries, date],
  );

  const totals = useMemo(() => {
    return todayEntries.reduce(
      (total, entry) => ({
        calories: total.calories + entry.calories * entry.quantity,
        protein: total.protein + entry.protein * entry.quantity,
        carbs: total.carbs + entry.carbs * entry.quantity,
        fats: total.fats + entry.fats * entry.quantity,
        fiber: total.fiber + (entry.fiber ?? 0) * entry.quantity,
        sugar: total.sugar + (entry.sugar ?? 0) * entry.quantity,
        saturatedFat: total.saturatedFat + (entry.saturatedFat ?? 0) * entry.quantity,
        sodium: total.sodium + (entry.sodium ?? 0) * entry.quantity,
        cholesterol: total.cholesterol + (entry.cholesterol ?? 0) * entry.quantity,
      }),
      {
        calories: 0,
        protein: 0,
        carbs: 0,
        fats: 0,
        fiber: 0,
        sugar: 0,
        saturatedFat: 0,
        sodium: 0,
        cholesterol: 0,
      },
    );
  }, [todayEntries]);

  // Ideas for the workout meals: quick carbs before, protein after.
  const workoutSuggestions = useMemo(() => {
    if (selectedMeal === 'Pre-workout') {
      return ALL_FOODS.filter((f) => f.carbs >= 20 && f.fats <= 6 && f.protein >= 1 && f.calories <= 320)
        .sort((a, b) => (b.carbs - b.fats * 2) - (a.carbs - a.fats * 2))
        .slice(0, 10);
    }
    if (selectedMeal === 'Post-workout') {
      return ALL_FOODS.filter((f) => f.protein >= 18 && f.fats <= 14)
        .sort((a, b) => b.protein / Math.max(b.calories, 1) - a.protein / Math.max(a.calories, 1))
        .slice(0, 10);
    }
    return [];
  }, [selectedMeal]);

  const filteredFoods = useMemo(() => {
    // Every word must appear somewhere in the name, in any order.
    const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);

    const pool =
      foodFilter === 'recent'
        ? recentIds.map((id) => ALL_FOODS.find((f) => f.id === id)).filter(Boolean) as Food[]
        : foodFilter === 'fav'
          ? favIds.map((id) => ALL_FOODS.find((f) => f.id === id)).filter(Boolean) as Food[]
          : ALL_FOODS;

    return pool.filter((food) => {
      const name = food.name.toLowerCase();
      if (!words.every((w) => name.includes(w))) return false;
      if (foodFilter === 'veg') return !isNonVeg(food.name);
      if (foodFilter === 'nonveg') return isNonVeg(food.name);
      if (foodFilter === 'protein') return food.protein >= 15;
      return true;
    }).slice(0, 40);
  }, [search, foodFilter, favIds, recentIds]);

  function addFood() {
    if (!selectedFood) {
      Alert.alert('Select a food', 'Choose a food from the list first.');
      return;
    }

    const amount = Number(quantity);

    if (!Number.isFinite(amount) || amount <= 0 || amount > 100) {
      Alert.alert(
        'Invalid quantity',
        'Enter a quantity greater than 0 and no more than 100 servings.',
      );
      return;
    }

    const entry: FoodEntry = {
      ...selectedFood,
      entryId: makeId(),
      date,
      meal: selectedMeal,
      quantity: amount,
    };

    haptic.success();
    setEntries((previous) => [entry, ...previous]);
    rememberRecent(selectedFood.id);

    setSearch('');
    setSelectedFood(null);
    setQuantity('1');
  }

  function addCustomFood() {
    const name = customName.trim();
    const calories = Number(customCalories);
    const protein = Number(customProtein || '0');
    const carbs = Number(customCarbs || '0');
    const fats = Number(customFats || '0');
    const fiber = Number(customFiber || '0');
    const sugar = Number(customSugar || '0');
    const saturatedFat = Number(customSaturatedFat || '0');
    const sodium = Number(customSodium || '0');
    const cholesterol = Number(customCholesterol || '0');

    if (!name || !customCalories.trim()) {
      Alert.alert(
        'Missing information',
        'Enter a food name and its calorie value.',
      );
      return;
    }

    if (
      ![calories, protein, carbs, fats, fiber, sugar, saturatedFat, sodium, cholesterol].every(
        (value) => Number.isFinite(value) && value >= 0,
      )
    ) {
      Alert.alert(
        'Invalid nutrition values',
        'Enter valid, non-negative numbers.',
      );
      return;
    }

    const entry: FoodEntry = {
      id: makeId(),
      entryId: makeId(),
      name,
      serving: '1 custom serving',
      calories,
      protein,
      carbs,
      fats,
      fiber,
      sugar,
      saturatedFat,
      sodium,
      cholesterol,
      date,
      meal: selectedMeal,
      quantity: 1,
    };

    setEntries((previous) => [entry, ...previous]);

    setCustomName('');
    setCustomCalories('');
    setCustomProtein('');
    setCustomCarbs('');
    setCustomFats('');
    setCustomFiber('');
    setCustomSugar('');
    setCustomSaturatedFat('');
    setCustomSodium('');
    setCustomCholesterol('');
    setShowCustom(false);
  }

  function removeEntry(entryId: string) {
    // React Native's Alert.alert buttons do not behave consistently on web.
    // Use the browser confirmation dialog for the web build, and native Alert elsewhere.
    if (Platform.OS === 'web') {
      const confirmed =
        typeof window !== 'undefined' &&
        window.confirm('Remove this food from your log?');

      if (confirmed) {
        setEntries((previous) =>
          previous.filter((entry) => entry.entryId !== entryId),
        );
      }
      return;
    }

    Alert.alert(
      'Remove food?',
      'Are you sure you want to remove this entry?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            setEntries((previous) =>
              previous.filter((entry) => entry.entryId !== entryId),
            );
          },
        },
      ],
    );
  }

  function changeDate(direction: -1 | 1) {
    const current = new Date(`${date}T12:00:00`);

    current.setDate(current.getDate() + direction);

    setDate(getLocalDate(current));
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.heading}>Nutrition</Text>
        <Text style={styles.subtitle}>Fuel your progress.</Text>

        {/* Date selector */}
        <View style={styles.dateRow}>
          <Pressable
            style={styles.dateButton}
            onPress={() => changeDate(-1)}
          >
            <Text style={styles.dateButtonText}>‹</Text>
          </Pressable>

          <View style={styles.dateCenter}>
            <Text style={styles.dateTitle}>
              {date === getLocalDate() ? "Today's Nutrition" : date}
            </Text>
            <Text style={styles.dateSubtitle}>
              {date === getLocalDate() ? 'Daily food log' : 'Food history'}
            </Text>
          </View>

          <Pressable
            style={[
              styles.dateButton,
              date === getLocalDate() && styles.disabledButton,
            ]}
            disabled={date === getLocalDate()}
            onPress={() => changeDate(1)}
          >
            <Text style={styles.dateButtonText}>›</Text>
          </Pressable>
        </View>

        {/* Daily totals */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Daily Calories</Text>

          <Text style={styles.calories}>
            {Math.round(totals.calories).toLocaleString()}
            <Text style={styles.calorieTarget}>
              {' '}/ {targets.calories.toLocaleString()} kcal
            </Text>
          </Text>

          <View style={styles.progressBackground}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.min(
                    (totals.calories / targets.calories) * 100,
                    100,
                  )}%`,
                },
              ]}
            />
          </View>

          <Text style={styles.description}>
            {Math.max(
              0,
              Math.round(targets.calories - totals.calories),
            ).toLocaleString()}{' '}
            kcal remaining
          </Text>

          <View style={styles.macroRow}>
            <MacroCard
              label="PROTEIN"
              value={totals.protein}
              target={targets.protein}
            />
            <MacroCard
              label="CARBS"
              value={totals.carbs}
              target={targets.carbs}
            />
            <MacroCard
              label="FATS"
              value={totals.fats}
              target={targets.fats}
            />
          </View>

          <View style={styles.fiberPanel}>
            <View style={styles.fiberHeader}>
              <Text style={styles.fiberTitle}>DIETARY FIBRE</Text>
              <Text style={styles.fiberValue}>
                {numberText(totals.fiber)} / 30 g
              </Text>
            </View>
            <View style={styles.miniProgressBackground}>
              <View
                style={[
                  styles.miniProgressFill,
                  { width: `${Math.min((totals.fiber / 30) * 100, 100)}%` },
                ]}
              />
            </View>
            <Text style={styles.description}>
              Fibre supports digestion and helps you feel full. Food values are estimates.
            </Text>
          </View>

          <Text style={styles.nutrientHeading}>MORE NUTRIENTS</Text>
          <View style={styles.nutrientGrid}>
            <NutrientItem label="SUGAR" value={`${numberText(totals.sugar)} g`} />
            <NutrientItem label="SATURATED FAT" value={`${numberText(totals.saturatedFat)} g`} />
            <NutrientItem label="SODIUM" value={`${Math.round(totals.sodium)} mg`} />
            <NutrientItem label="CHOLESTEROL" value={`${Math.round(totals.cholesterol)} mg`} />
          </View>
          <Text style={styles.description}>These values are estimates. Older saved foods without these details count as 0 until edited or logged again.</Text>
        </View>

        {/* Daily water tracker */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Daily Water 💧</Text>
          <Text style={styles.waterAmountText}>
            {(waterAmount / 1000).toFixed(2)} L <Text style={styles.waterGoalMuted}>/ {(waterGoal / 1000).toFixed(2)} L</Text>
          </Text>
          <View style={styles.progressBackground}>
            <View style={[styles.progressFill, { width: `${Math.min((waterAmount / Math.max(waterGoal, 1)) * 100, 100)}%` }]} />
          </View>
          <Text style={styles.description}>
            {waterAmount >= waterGoal ? 'Daily water goal reached! 💧' : `${((waterGoal - waterAmount) / 1000).toFixed(2)} L remaining today.`}
          </Text>
          <View style={styles.waterButtonRow}>
            {[250, 500, 750].map((ml) => (
              <Pressable key={ml} style={styles.waterButton} onPress={() => void saveWater(waterAmount + ml, waterGoal)}>
                <Text style={styles.waterButtonText}>+{ml} ml</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.waterGoalRow}>
            <Text style={styles.description}>Daily goal</Text>
            <View style={styles.waterGoalControls}>
              <Pressable accessibilityLabel="Decrease water goal" style={styles.goalAdjustButton} onPress={() => void saveWater(waterAmount, Math.max(500, waterGoal - 250))}>
                <Text style={styles.waterButtonText}>−</Text>
              </Pressable>
              <Text style={styles.waterGoalText}>{(waterGoal / 1000).toFixed(2)} L</Text>
              <Pressable accessibilityLabel="Increase water goal" style={styles.goalAdjustButton} onPress={() => void saveWater(waterAmount, Math.min(10000, waterGoal + 250))}>
                <Text style={styles.waterButtonText}>+</Text>
              </Pressable>
            </View>
          </View>
          {waterAmount > 0 ? (
            <Pressable onPress={() => void saveWater(0, waterGoal)}>
              <Text style={styles.resetWaterText}>Reset today's water</Text>
            </Pressable>
          ) : null}
        </View>

        {/* Food logging */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Add Food</Text>

          <Text style={styles.fieldLabel}>Choose a meal</Text>

          <View style={styles.mealRow}>
            {MEALS.map((meal) => (
              <Pressable
                key={meal}
                onPress={() => setSelectedMeal(meal)}
                style={[
                  styles.mealChip,
                  selectedMeal === meal && styles.selectedChip,
                ]}
              >
                <Text
                  style={[
                    styles.mealChipText,
                    selectedMeal === meal && styles.selectedChipText,
                  ]}
                >
                  {meal}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.fieldLabel}>Search foods</Text>

          <TextInput
            value={search}
            onChangeText={(value) => {
              setSearch(value);
              setSelectedFood(null);
            }}
            placeholder="Search roti, dal, paneer, chicken, eggs..."
            placeholderTextColor="#777D8B"
            style={styles.input}
            autoCapitalize="none"
          />

          {workoutSuggestions.length > 0 && search.trim() === '' && !selectedFood ? (
            <View>
              <Text style={styles.fieldLabel}>
                {selectedMeal === 'Pre-workout'
                  ? '⚡ Good before training: quick carbs, low fat'
                  : '💪 Good after training: protein-rich'}
              </Text>
              <View style={styles.mealRow}>
                {workoutSuggestions.map((food) => (
                  <Pressable
                    key={food.id}
                    onPress={() => { setSelectedFood(food); setSearch(food.name); }}
                    style={styles.mealChip}
                  >
                    <Text style={styles.mealChipText}>
                      {food.name.length > 34 ? `${food.name.slice(0, 32)}…` : food.name}
                      {` · ${selectedMeal === 'Post-workout' ? `${numberText(food.protein)}g P` : `${food.calories} kcal`}`}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          <View style={styles.mealRow}>
            {FOOD_FILTERS.map((f) => (
              <Pressable
                key={f.id}
                onPress={() => setFoodFilter(f.id)}
                style={[styles.mealChip, foodFilter === f.id && styles.selectedChip]}
              >
                <Text style={[styles.mealChipText, foodFilter === f.id && styles.selectedChipText]}>
                  {f.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.fieldLabel}>
            {filteredFoods.length === 0 && (foodFilter === 'fav' || foodFilter === 'recent')
              ? foodFilter === 'fav' ? 'No favourites yet. Tap ☆ next to a food.' : 'Foods you log will show up here.'
              : `${ALL_FOODS.length} Indian & quick foods · approximate serving values`}
          </Text>
          {filteredFoods.map((food, foodIndex) => (
            <Pressable
              key={`${food.id}-${foodIndex}`}
              style={[
                styles.foodOption,
                selectedFood?.id === food.id && styles.selectedFoodOption,
              ]}
              onPress={() => {
                setSelectedFood(food);
                setSearch(food.name);
              }}
            >
              <View style={styles.foodOptionText}>
                <Text style={styles.foodName}>{food.name}</Text>
                <Text style={styles.foodServing}>{food.serving}</Text>
              </View>

              <Text style={styles.foodCalories}>
                {food.calories} kcal
              </Text>
              <Pressable onPress={() => toggleFav(food.id)} hitSlop={10}>
                <Text style={{ color: palette.accent, fontSize: 20, marginLeft: 10 }}>
                  {favIds.includes(food.id) ? '★' : '☆'}
                </Text>
              </Pressable>
            </Pressable>
          ))}

          {selectedFood && (
            <View style={styles.selectedFoodBox}>
              <Text style={styles.selectedFoodName}>
                {selectedFood.name}
              </Text>

              <Text style={styles.description}>
                Per {selectedFood.serving}: {selectedFood.calories} kcal
                {' · '}P {numberText(selectedFood.protein)} g
                {' · '}C {numberText(selectedFood.carbs)} g
                {' · '}F {numberText(selectedFood.fats)} g
                {' · '}Fibre {numberText(selectedFood.fiber)} g
                {' · '}Sugar {numberText(selectedFood.sugar)} g
                {' · '}Sat. fat {numberText(selectedFood.saturatedFat)} g
                {' · '}Sodium {Math.round(selectedFood.sodium)} mg
              </Text>

              <Text style={styles.fieldLabel}>
                Quantity (number of servings)
              </Text>

              <TextInput
                value={quantity}
                onChangeText={setQuantity}
                keyboardType="decimal-pad"
                placeholder="1"
                placeholderTextColor="#777D8B"
                style={styles.input}
              />

              <Pressable style={styles.primaryButton} onPress={addFood}>
                <Text style={styles.primaryButtonText}>
                  Add to {selectedMeal} +
                </Text>
              </Pressable>
            </View>
          )}

          <Pressable
            style={styles.secondaryButton}
            onPress={() => setShowCustom((value) => !value)}
          >
            <Text style={styles.secondaryButtonText}>
              {showCustom ? 'Cancel custom food' : '+ Add custom food / meal'}
            </Text>
          </Pressable>

          {showCustom && (
            <View style={styles.customForm}>
              <Text style={styles.fieldLabel}>Food name</Text>
              <TextInput
                value={customName}
                onChangeText={setCustomName}
                placeholder="Homemade chicken curry"
                placeholderTextColor="#777D8B"
                style={styles.input}
              />

              <NumberField
                label="Calories (kcal)"
                value={customCalories}
                onChangeText={setCustomCalories}
              />
              <NumberField
                label="Protein (g)"
                value={customProtein}
                onChangeText={setCustomProtein}
              />
              <NumberField
                label="Carbs (g)"
                value={customCarbs}
                onChangeText={setCustomCarbs}
              />
              <NumberField
                label="Fats (g)"
                value={customFats}
                onChangeText={setCustomFats}
              />
              <NumberField
                label="Fibre (g)"
                value={customFiber}
                onChangeText={setCustomFiber}
              />
              <NumberField label="Sugar (g)" value={customSugar} onChangeText={setCustomSugar} />
              <NumberField label="Saturated fat (g)" value={customSaturatedFat} onChangeText={setCustomSaturatedFat} />
              <NumberField label="Sodium (mg)" value={customSodium} onChangeText={setCustomSodium} />
              <NumberField label="Cholesterol (mg)" value={customCholesterol} onChangeText={setCustomCholesterol} />

              <Pressable
                style={styles.primaryButton}
                onPress={addCustomFood}
              >
                <Text style={styles.primaryButtonText}>
                  Save Custom Food
                </Text>
              </Pressable>
            </View>
          )}
        </View>

        {/* Food log */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            Food Log · {todayEntries.length} item
            {todayEntries.length === 1 ? '' : 's'}
          </Text>

          {!loaded ? (
            <Text style={styles.description}>Loading saved food...</Text>
          ) : todayEntries.length === 0 ? (
            <Text style={styles.description}>
              Nothing logged for this date yet. Add your first food above.
            </Text>
          ) : (
            MEALS.map((meal) => {
              const mealEntries = todayEntries.filter(
                (entry) => entry.meal === meal,
              );

              if (mealEntries.length === 0) return null;

              return (
                <View key={meal} style={styles.mealSection}>
                  <Text style={styles.mealHeading}>
                    {meal}
                    {' · '}
                    {Math.round(mealEntries.reduce((sum, e) => sum + e.calories * e.quantity, 0))} kcal
                  </Text>

                  {mealEntries.map((entry) => (
                    <View key={entry.entryId} style={styles.logEntry}>
                      <View style={styles.logEntryDetails}>
                        <Text style={styles.foodName}>{entry.name}</Text>

                        <Text style={styles.foodServing}>
                          {numberText(entry.quantity)} × {entry.serving}
                        </Text>

                        <Text style={styles.logMacros}>
                          P {numberText(entry.protein * entry.quantity)} g
                          {' · '}C {numberText(entry.carbs * entry.quantity)} g
                          {' · '}F {numberText(entry.fats * entry.quantity)} g
                          {' · '}Fibre {numberText((entry.fiber ?? 0) * entry.quantity)} g
                          {' · '}Sugar {numberText((entry.sugar ?? 0) * entry.quantity)} g
                          {' · '}Sat. fat {numberText((entry.saturatedFat ?? 0) * entry.quantity)} g
                          {' · '}Na {Math.round((entry.sodium ?? 0) * entry.quantity)} mg
                        </Text>
                      </View>

                      <View style={styles.logEntryRight}>
                        <Text style={styles.foodCalories}>
                          {Math.round(
                            entry.calories * entry.quantity,
                          )}{' '}
                          kcal
                        </Text>

                        <Pressable
                          onPress={() => removeEntry(entry.entryId)}
                          hitSlop={8}
                        >
                          <Text style={styles.removeText}>Remove</Text>
                        </Pressable>
                      </View>
                    </View>
                  ))}
                </View>
              );
            })
          )}

          <Text style={styles.saveStatus}>{saveStatus}</Text>
        </View>

        {/* Custom recipe builder */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>🍲 Custom Recipe Builder</Text>
          <Text style={styles.description}>Create a homemade recipe from foods in your library. Nutrition is estimated from each ingredient's listed serving.</Text>
          <Text style={styles.fieldLabel}>Recipe name</Text>
          <TextInput value={recipeName} onChangeText={setRecipeName} placeholder="e.g. Homemade paneer bhurji" placeholderTextColor="#777D8B" style={styles.input} />
          <Text style={styles.fieldLabel}>Number of servings this recipe makes</Text>
          <TextInput value={recipeServings} onChangeText={setRecipeServings} keyboardType="number-pad" placeholder="2" placeholderTextColor="#777D8B" style={styles.input} />
          <Text style={styles.fieldLabel}>Find an ingredient</Text>
          <TextInput value={recipeSearch} onChangeText={(value) => { setRecipeSearch(value); setRecipeSelectedFood(null); }} placeholder="Search roti, paneer, rice, egg..." placeholderTextColor="#777D8B" style={styles.input} />
          {recipeSearch.trim() !== '' && ALL_FOODS.filter((food) => recipeSearch.trim().toLowerCase().split(/\s+/).every((w) => food.name.toLowerCase().includes(w))).slice(0, 8).map((food) => (
            <Pressable key={food.id} style={[styles.foodOption, recipeSelectedFood?.id === food.id && styles.selectedFoodOption]} onPress={() => setRecipeSelectedFood(food)}>
              <View style={styles.foodOptionText}><Text style={styles.foodName}>{food.name}</Text><Text style={styles.foodServing}>{food.serving}</Text></View><Text style={styles.foodCalories}>{food.calories} kcal</Text>
            </Pressable>
          ))}
          {recipeSelectedFood && <View><Text style={styles.description}>Selected: {recipeSelectedFood.name} ({recipeSelectedFood.serving})</Text><Text style={styles.fieldLabel}>Quantity in listed servings</Text><TextInput value={recipeIngredientQuantity} onChangeText={setRecipeIngredientQuantity} keyboardType="decimal-pad" style={styles.input} placeholder="1" placeholderTextColor="#777D8B"/><Pressable style={styles.secondaryButton} onPress={addRecipeIngredient}><Text style={styles.secondaryButtonText}>+ Add ingredient</Text></Pressable></View>}
          {recipeIngredients.map((item, index) => <View key={`${item.food.id}-${index}`} style={styles.recipeIngredientRow}><View style={styles.foodOptionText}><Text style={styles.foodName}>{item.food.name} × {numberText(item.quantity)}</Text><Text style={styles.foodServing}>{Math.round(item.food.calories * item.quantity)} kcal</Text></View><Pressable onPress={() => setRecipeIngredients((prev) => prev.filter((_, i) => i !== index))}><Text style={styles.removeText}>Remove</Text></Pressable></View>)}
          {recipeIngredients.length > 0 && <Text style={styles.description}>Whole recipe: {Math.round(recipeNutrition({ ingredients: recipeIngredients }).calories)} kcal · P {numberText(recipeNutrition({ ingredients: recipeIngredients }).protein)} g · C {numberText(recipeNutrition({ ingredients: recipeIngredients }).carbs)} g · F {numberText(recipeNutrition({ ingredients: recipeIngredients }).fats)} g</Text>}
          <Pressable style={styles.primaryButton} onPress={() => void saveRecipe()}><Text style={styles.primaryButtonText}>Save recipe</Text></Pressable>
          {savedRecipes.length > 0 && <><Text style={styles.fieldLabel}>Saved recipes · add to {selectedMeal}</Text>{savedRecipes.map((recipe) => { const n = recipeNutrition(recipe, recipe.servings); return <View key={recipe.id} style={styles.savedRecipeRow}><View style={styles.foodOptionText}><Text style={styles.foodName}>{recipe.name}</Text><Text style={styles.foodServing}>{recipe.servings} servings · {Math.round(n.calories)} kcal/serving · P {numberText(n.protein)} g</Text></View><Pressable style={styles.recipeLogButton} onPress={() => logRecipe(recipe)}><Text style={styles.recipeLogText}>Add</Text></Pressable><Pressable onPress={() => void persistRecipes(savedRecipes.filter((item) => item.id !== recipe.id))}><Text style={styles.removeText}>Delete</Text></Pressable></View>; })}</>}
        </View>

        {/* AI food scanner */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>📸 AI Food Scanner</Text>
          <Text style={styles.description}>Choose which AI analyzes your food photo. Your choice is saved on this device.</Text>
          <Text style={styles.fieldLabel}>Food scanner provider</Text>
          <View style={styles.scanButtonRow}>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: scanProvider === 'gemini' }} style={[styles.scanButton, scanProvider === 'gemini' && styles.scanProviderActive]} onPress={() => void chooseScanProvider('gemini')} disabled={scanLoading}><Text style={styles.scanButtonText}>{scanProvider === 'gemini' ? '✓ Gemini selected' : 'Use Gemini'}</Text></Pressable>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: scanProvider === 'openai' }} style={[styles.scanButton, scanProvider === 'openai' && styles.scanProviderActive]} onPress={() => void chooseScanProvider('openai')} disabled={scanLoading}><Text style={styles.scanButtonText}>{scanProvider === 'openai' ? '✓ OpenAI selected' : 'Use OpenAI'}</Text></Pressable>
          </View>
          <Text style={styles.description}>Selected: {scanProvider === 'gemini' ? 'Google Gemini' : 'OpenAI'}. Usage limits and charges depend on your provider account.</Text>
          <Text style={styles.description}>Take a photo or choose a food photo. Review estimated nutrition before logging it.</Text>
          <Text style={styles.fieldLabel}>Know what it is? (optional)</Text>
          <TextInput value={scanHint} onChangeText={setScanHint} style={styles.input} placeholder="e.g. chicken biryani, 1 plate" placeholderTextColor="#777D8B" editable={!scanLoading} />
          <View style={styles.scanButtonRow}>
            <Pressable style={styles.scanButton} onPress={() => void pickFoodImage('camera')} disabled={scanLoading}><Text style={styles.scanButtonText}>Take Photo</Text></Pressable>
            <Pressable style={styles.scanButton} onPress={() => void pickFoodImage('library')} disabled={scanLoading}><Text style={styles.scanButtonText}>Choose Photo</Text></Pressable>
          </View>
          {scanImage && <Image source={{ uri: scanImage }} style={styles.scanPreview} resizeMode="contain" />}
          {scanLoading && <View style={styles.scanLoading}><ActivityIndicator color={palette.accent} /><Text style={styles.description}>Analyzing food photo…</Text></View>}
          {!!scanError && <Text style={styles.scanError}>{scanError}</Text>}
          {!!scanNotes && <Text style={styles.description}>{scanNotes}</Text>}
          {scannedFoods.length > 0 && <>
            <Text style={styles.scanSectionTitle}>Review detected food</Text>
            <View style={styles.scannedFoodCard}>
              <Text style={styles.fieldLabel}>Not the right food? Tell it what it is</Text>
              <TextInput value={scanCorrection} onChangeText={setScanCorrection} style={styles.input} placeholder="e.g. paneer butter masala with 2 rotis" placeholderTextColor="#777D8B" editable={!scanLoading} />
              <Pressable style={styles.scanButton} onPress={() => void reanalyzeWithCorrection()} disabled={scanLoading}><Text style={styles.scanButtonText}>Re-analyze as this</Text></Pressable>
            </View>
            <Text style={styles.fieldLabel}>Add items to meal</Text>
            <View style={styles.scanMealRow}>{MEALS.map((meal) => <Pressable key={meal} onPress={() => setScanMeal(meal)} style={[styles.scanMealOption, scanMeal === meal && styles.scanMealOptionActive]}><Text style={[styles.scanMealText, scanMeal === meal && styles.scanMealTextActive]}>{meal}</Text></Pressable>)}</View>
            {scannedFoods.map((food) => <View key={food.id} style={styles.scannedFoodCard}>
              <Text style={styles.fieldLabel}>Food name</Text>
              <TextInput value={food.name} onChangeText={(v) => updateScannedFood(food.id, 'name', v)} style={styles.input} placeholder="Food name" placeholderTextColor="#777D8B" />
              <Text style={styles.fieldLabel}>Serving description</Text>
              <TextInput value={food.serving || ''} onChangeText={(v) => updateScannedFood(food.id, 'serving', v)} style={styles.input} placeholder="1 serving" placeholderTextColor="#777D8B" />
              <View style={styles.scanNutrientGrid}>
                {([{key:'calories',label:'Calories (kcal)'},{key:'protein',label:'Protein (g)'},{key:'carbs',label:'Carbs (g)'},{key:'fats',label:'Fat (g)'},{key:'fiber',label:'Fibre (g)'},{key:'sugar',label:'Sugar (g)'}] as const).map((field) => <View key={field.key} style={styles.scanNutrientItem}><Text style={styles.fieldLabel}>{field.label}</Text><TextInput value={String(food[field.key] ?? 0)} onChangeText={(v) => updateScannedFood(food.id, field.key, v)} keyboardType="decimal-pad" style={styles.input} /></View>)}
              </View>
              <Pressable onPress={() => setScannedFoods((prev) => prev.filter((item) => item.id !== food.id))}><Text style={styles.removeText}>Remove detected item</Text></Pressable>
            </View>)}
            {scannedFoods.length > 0 && <Pressable style={styles.primaryButton} onPress={addScannedFoodsToLog}><Text style={styles.primaryButtonText}>Add Foods to Nutrition Log</Text></Pressable>}
          </>}
        </View>

        <Text style={styles.footer}>CONSISTENCY BUILDS PROGRESS.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function MacroCard({
  label,
  value,
  target,
}: {
  label: string;
  value: number;
  target: number;
}) {
  const progress = Math.min(value / target, 1);

  return (
    <View style={styles.macroCard}>
      <Text style={styles.macroLabel}>{label}</Text>
      <Text style={styles.macroValue}>{Math.round(value)} g</Text>
      <Text style={styles.macroTarget}>of {target} g</Text>

      <View style={styles.miniProgressBackground}>
        <View
          style={[styles.miniProgressFill, { width: `${progress * 100}%` }]}
        />
      </View>
    </View>
  );
}

function NutrientItem({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.nutrientItem}>
      <Text style={styles.nutrientLabel}>{label}</Text>
      <Text style={styles.nutrientValue}>{value}</Text>
    </View>
  );
}

function NumberField({
  label,
  value,
  onChangeText,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
}) {
  return (
    <>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        keyboardType="decimal-pad"
        placeholder="0"
        placeholderTextColor="#777D8B"
        style={styles.input}
      />
    </>
  );
}

const styles = themedStyles(() => ({
  screen: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  content: {
    padding: 20,
    paddingTop: 64,
    paddingBottom: 48,
  },
  heading: {
    color: '#FFFFFF',
    fontSize: 30,
    fontWeight: '800',
  },
  subtitle: {
    color: '#858B99',
    fontSize: 14,
    marginTop: 8,
    marginBottom: 24,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: glass.fill, ...glass.web,
    borderRadius: 16,
    padding: 10,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: glass.edge, ...glass.lit,
  },
  dateButton: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: glass.fillRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledButton: {
    opacity: 0.3,
  },
  dateButtonText: {
    color: palette.accent,
    fontSize: 28,
    fontWeight: '700',
    lineHeight: 32,
  },
  dateCenter: {
    alignItems: 'center',
    flex: 1,
  },
  dateTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  dateSubtitle: {
    color: '#858B99',
    fontSize: 11,
    marginTop: 3,
  },
  card: {
    backgroundColor: glass.fill, ...glass.web,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: glass.edge, ...glass.lit,
    padding: 18,
    marginBottom: 16,
  },
  cardTitle: {
    color: palette.accent,
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 8,
  },
  calories: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '800',
    marginTop: 10,
    marginBottom: 14,
  },
  calorieTarget: {
    color: '#858B99',
    fontSize: 13,
    fontWeight: '500',
  },
  progressBackground: {
    height: 8,
    backgroundColor: glass.track,
    borderRadius: 8,
    overflow: 'hidden',
  },
  progressFill: {
    height: 8,
    backgroundColor: palette.accent,
    borderRadius: 8,
  },
  description: {
    color: '#C3C7D1',
    fontSize: 13,
    lineHeight: 20,
    marginTop: 10,
  },
  macroRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 18,
  },
  fiberPanel: {
    marginTop: 14,
    padding: 12,
    backgroundColor: glass.fillRaised,
    borderRadius: 12,
  },
  fiberHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  fiberTitle: {
    color: '#C3C7D1',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  fiberValue: {
    color: palette.accent,
    fontSize: 14,
    fontWeight: '800',
  },
  nutrientHeading: {
    color: '#C3C7D1',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    marginTop: 18,
    marginBottom: 9,
  },
  nutrientGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  nutrientItem: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: glass.fillRaised,
    borderRadius: 10,
    padding: 12,
  },
  nutrientLabel: {
    color: '#858B99',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  nutrientValue: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    marginTop: 7,
  },
  macroCard: {
    flex: 1,
    minWidth: 0,
    backgroundColor: glass.fillRaised,
    borderRadius: 12,
    padding: 10,
  },
  macroLabel: {
    color: '#858B99',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  macroValue: {
    color: palette.accent,
    fontSize: 17,
    fontWeight: '800',
    marginTop: 8,
  },
  macroTarget: {
    color: '#858B99',
    fontSize: 10,
    marginTop: 3,
  },
  miniProgressBackground: {
    height: 4,
    backgroundColor: glass.track,
    borderRadius: 4,
    overflow: 'hidden',
    marginTop: 9,
  },
  miniProgressFill: {
    height: 4,
    backgroundColor: palette.accent,
    borderRadius: 4,
  },
  waterAmountText: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '800',
    marginTop: 8,
    marginBottom: 14,
  },
  waterGoalMuted: {
    color: '#858B99',
    fontSize: 14,
    fontWeight: '500',
  },
  waterButtonRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 16,
  },
  waterButton: {
    flex: 1,
    backgroundColor: glass.tint,
    borderColor: palette.accent,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: 'center',
  },
  waterButtonText: {
    color: palette.accent,
    fontSize: 13,
    fontWeight: '800',
  },
  waterGoalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  waterGoalControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  goalAdjustButton: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: glass.fillRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waterGoalText: {
    color: '#FFFFFF',
    fontWeight: '800',
    minWidth: 48,
    textAlign: 'center',
  },
  resetWaterText: {
    color: '#F87171',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 14,
  },

  fieldLabel: {
    color: '#C3C7D1',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 14,
    marginBottom: 8,
  },
  mealRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  mealChip: {
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    backgroundColor: glass.fillRaised,
    borderWidth: 1,
    borderColor: glass.edge,
  },
  selectedChip: {
    backgroundColor: glass.tint,
    borderColor: palette.accent,
  },
  mealChipText: {
    color: '#C3C7D1',
    fontSize: 11,
    fontWeight: '700',
  },
  selectedChipText: {
    color: palette.accent,
  },
  input: {
    backgroundColor: glass.fillInset,
    borderColor: glass.edge,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    color: '#FFFFFF',
    fontSize: 14,
  },
  foodOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    marginTop: 7,
    backgroundColor: glass.fillRaised,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: glass.edge,
    gap: 8,
  },
  selectedFoodOption: {
    backgroundColor: glass.tint,
    borderColor: palette.accent,
  },
  foodOptionText: {
    flex: 1,
  },
  foodName: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  foodServing: {
    color: '#858B99',
    fontSize: 11,
    marginTop: 4,
  },
  foodCalories: {
    color: palette.accent,
    fontSize: 12,
    fontWeight: '800',
  },
  loadingButton: {
    opacity: 0.65,
  },
  errorText: {
    color: '#F87171',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 10,
  },
  usdaResultsBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: glass.fill, ...glass.web,
    borderWidth: 1,
    borderColor: glass.tintEdge,
  },
  usdaResultsHeading: {
    color: palette.accent,
    fontSize: 12,
    fontWeight: '800',
    marginBottom: 4,
  },
  selectedFoodBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: glass.fillRaised,
    borderWidth: 1,
    borderColor: glass.tintEdge,
  },
  selectedFoodName: {
    color: palette.accent,
    fontSize: 15,
    fontWeight: '800',
  },
  primaryButton: {
    backgroundColor: palette.accent,
    borderRadius: 11,
    padding: 14,
    alignItems: 'center',
    marginTop: 14,
  },
  primaryButtonText: {
    color: '#11150A',
    fontSize: 14,
    fontWeight: '800',
  },
  secondaryButton: {
    borderRadius: 11,
    padding: 14,
    alignItems: 'center',
    marginTop: 14,
    borderWidth: 1,
    borderColor: palette.accent,
  },
  secondaryButtonText: {
    color: palette.accent,
    fontSize: 13,
    fontWeight: '800',
  },
  customForm: {
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: glass.fillRaised,
  },
  mealSection: {
    marginTop: 16,
  },
  mealHeading: {
    color: palette.accent,
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 8,
  },
  logEntry: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: glass.edge,
    gap: 10,
  },
  logEntryDetails: {
    flex: 1,
  },
  logEntryRight: {
    alignItems: 'flex-end',
    gap: 10,
  },
  logMacros: {
    color: '#858B99',
    fontSize: 11,
    marginTop: 5,
  },
  removeText: {
    color: '#F87171',
    fontSize: 11,
    fontWeight: '700',
  },
  saveStatus: {
    color: '#858B99',
    fontSize: 10,
    marginTop: 16,
  },
  footer: {
    color: '#606675',
    fontSize: 10,
    letterSpacing: 2,
    textAlign: 'center',
    marginTop: 10,
  },
  recipeIngredientRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: glass.edge },
  savedRecipeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: glass.edge },
  recipeLogButton: { backgroundColor: palette.accent, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  recipeLogText: { color: '#0B0D12', fontWeight: '800' },

  scanButtonRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  scanButton: { flex: 1, backgroundColor: glass.fillRaised, borderColor: palette.accent, borderWidth: 1, borderRadius: 11, padding: 13, alignItems: 'center' },
  scanButtonText: { color: palette.accent, fontSize: 13, fontWeight: '800' },
  scanPreview: { width: '100%', height: 220, marginTop: 14, borderRadius: 12, backgroundColor: glass.fill, ...glass.web },
  scanLoading: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14 },
  scanError: { color: '#F87171', fontSize: 13, marginTop: 12, lineHeight: 19 },
  scanProviderActive: { borderColor: palette.accent, borderWidth: 1.5, backgroundColor: glass.tint },
  scanSectionTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800', marginTop: 16, marginBottom: 8 },
  scanMealRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8, marginBottom: 12 },
  scanMealOption: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: 9, borderWidth: 1, borderColor: glass.edge },
  scanMealOptionActive: { backgroundColor: palette.accent, borderColor: palette.accent },
  scanMealText: { color: '#C5C9D2', fontSize: 12 },
  scanMealTextActive: { color: '#11150A', fontWeight: '800' },
  scannedFoodCard: { backgroundColor: glass.fill, ...glass.web, borderRadius: 12, borderWidth: 1, borderColor: glass.edge, ...glass.lit, padding: 12, marginTop: 10 },
  scanNutrientGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  scanNutrientItem: { width: '31%', minWidth: 90, flexGrow: 1 },

}));

export default function NutritionScreenGated() {
  return (
    <FocusGate>
      <NutritionScreen />
    </FocusGate>
  );
}
