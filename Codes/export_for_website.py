"""Exports the trained model and the schools list for the Baseera website.
Run from the repo root:  python Codes/export_for_website.py
Writes website/data/model.json and website/data/schools.json
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error
from sklearn.model_selection import train_test_split

root = Path(__file__).resolve().parent.parent
df = pd.read_csv(root / 'Data' / 'مدارس_المملكة_تقييم_سنوي_شامل.csv').dropna().copy()

# Same feature order the website uses: qudrat, external, self
cols = ['قدرات_1447', 'التقويم_الخارجي_1447', 'التقويم_الذاتي_1447']
target = 'تحصيلي_1447'

mins = df[cols].min().values
maxs = df[cols].max().values
X = (df[cols].values - mins) / (maxs - mins)   # MinMaxScaler
y = df[target].values                          # kept in real score points

X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)
# The three factors are strongly correlated (Qudrat vs external evaluation = 0.78), so plain
# LinearRegression gives Qudrat a NEGATIVE weight (higher Qudrat -> lower Tahsili), which is wrong
# for the website. Ridge shrinks the weights and keeps them all positive.
lr = Ridge(alpha=50).fit(X_train, y_train)
assert (lr.coef_ > 0).all(), 'every factor must push Tahsili up'
mae = mean_absolute_error(y_test, lr.predict(X_test))

model = {
    'intercept': float(lr.intercept_),
    'weights': [float(w) for w in lr.coef_],
    'min': [float(v) for v in mins],
    'max': [float(v) for v in maxs],
    'mae': round(float(mae), 1),
}

admins = []
for admin_name, group in df.groupby('الإدارة', sort=True):
    schools = [{
        'name': str(r['اسم المدرسة']),
        'region': str(r['المنطقة']),
        'qudrat': float(r['قدرات_1447']),
        'external': float(r['التقويم_الخارجي_1447']),
        'self': float(r['التقويم_الذاتي_1447']),
        'tahsili': float(r[target]),
    } for _, r in group.sort_values('اسم المدرسة').iterrows()]
    admins.append({'name': str(admin_name), 'schools': schools})

out = root / 'website' / 'data'
out.mkdir(parents=True, exist_ok=True)
(out / 'model.json').write_text(json.dumps(model, ensure_ascii=False, indent=2), encoding='utf-8')
(out / 'schools.json').write_text(json.dumps(admins, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print(model)
print(len(admins), 'administrations,', sum(len(a['schools']) for a in admins), 'schools')
