from flask import request, jsonify
from . import api_bp
from ..db import get_wr_db, wr_create_table_for_person, wr_drop_table_for_person
from ..responses import success, error

# People CRUD (migrated from monolith /api/people*)
@api_bp.route('/api/people', methods=['GET'])
def people_list():
    with get_wr_db() as conn:
        c = conn.cursor()
        c.execute('SELECT id, name, created_at FROM people ORDER BY name')
        rows = c.fetchall()
        return jsonify([{'id': r[0], 'name': r[1], 'created_at': r[2]} for r in rows])

@api_bp.route('/api/people', methods=['POST'])
def people_add():
    data = request.get_json(force=True) or {}
    name = (data.get('name') or '').strip()
    if not name:
        return jsonify({'error': '人物名称不能为空'}), 400
    import sqlite3
    try:
        with get_wr_db() as conn:
            c = conn.cursor()
            c.execute('INSERT INTO people (name) VALUES (?)', (name,))
            pid = c.lastrowid
            conn.commit()
        wr_create_table_for_person(pid)
        return jsonify({'id': pid, 'name': name}), 201
    except sqlite3.IntegrityError:
        return jsonify({'error': '该人物已存在'}), 400

@api_bp.route('/api/people/<int:person_id>', methods=['PUT'])
def people_update(person_id: int):
    data = request.get_json(force=True) or {}
    name = (data.get('name') or '').strip()
    if not name:
        return jsonify({'error': '人物名称不能为空'}), 400
    import sqlite3
    try:
        with get_wr_db() as conn:
            c = conn.cursor()
            c.execute('UPDATE people SET name=? WHERE id=?', (name, person_id))
            conn.commit()
            if c.rowcount == 0:
                return jsonify({'error': '未找到该人物'}), 404
        return jsonify({'id': person_id, 'name': name})
    except sqlite3.IntegrityError:
        return jsonify({'error': '该人物名称已存在'}), 400

@api_bp.route('/api/people/<int:person_id>', methods=['DELETE'])
def people_delete(person_id: int):
    try:
        wr_drop_table_for_person(person_id)
        with get_wr_db() as conn:
            c = conn.cursor()
            c.execute('DELETE FROM people WHERE id=?', (person_id,))
            conn.commit()
            if c.rowcount == 0:
                return jsonify({'error': '未找到该人物'}), 404
        return jsonify({'success': True})
    except Exception:
        return jsonify({'error': '删除工作记录失败'}), 500

# Records endpoints (/api/records*)
@api_bp.route('/api/records/<int:person_id>', methods=['GET'])
def records_by_person(person_id: int):
    table = f'work_records_{person_id}'
    import sqlite3
    try:
        with get_wr_db() as conn:
            c = conn.cursor()
            c.execute(f'SELECT * FROM {table} ORDER BY date DESC')
            cols = [d[0] for d in c.description]
            rows = c.fetchall()
            out=[]
            for r in rows:
                item={}
                for i,k in enumerate(cols):
                    item[k]=r[i]
                out.append(item)
            return jsonify(out)
    except sqlite3.Error as e:
        return jsonify({'error': str(e)}), 500

@api_bp.route('/api/records', methods=['GET'])
def records_all():
    import sqlite3
    try:
        with get_wr_db() as conn:
            c = conn.cursor()
            c.execute('SELECT id, name FROM people')
            people=[{'id':r[0],'name':r[1]} for r in c.fetchall()]
        all_records=[]
        for p in people:
            pid=p['id']; tname=f'work_records_{pid}'
            try:
                with get_wr_db() as conn:
                    c=conn.cursor(); c.execute(f'SELECT * FROM {tname}')
                    cols=[d[0] for d in c.description]; rows=c.fetchall()
                for r in rows:
                    rec={}
                    for i,k in enumerate(cols): rec[k]=r[i]
                    rec['person_id']=pid; rec['person_name']=p['name']
                    all_records.append(rec)
            except sqlite3.Error:
                continue
        all_records.sort(key=lambda x: x.get('date') or '', reverse=True)
        return jsonify(all_records)
    except sqlite3.Error as e:
        return jsonify({'error': str(e)}), 500

@api_bp.route('/api/records/<int:person_id>', methods=['POST'])
def record_add(person_id: int):
    data = request.get_json(force=True) or {}
    date = data.get('date'); quantity = data.get('quantity'); type_field = data.get('type'); progress = data.get('progress'); notes = data.get('notes')
    if not date or quantity is None or type_field is None or progress is None:
        return jsonify({'error': '请填写所有必填字段'}), 400
    import sqlite3
    try:
        wr_create_table_for_person(person_id)
        table=f'work_records_{person_id}'
        with get_wr_db() as conn:
            c=conn.cursor()
            c.execute(f'INSERT INTO {table} (date, quantity, type, progress, notes) VALUES (?,?,?,?,?)', (date, int(quantity), str(type_field), int(progress), notes))
            last_id=c.lastrowid; conn.commit()
            c.execute(f'SELECT * FROM {table} WHERE id=?', (last_id,))
            cols=[d[0] for d in c.description]; row=c.fetchone(); item={}
            if row:
                for i,k in enumerate(cols): item[k]=row[i]
            return jsonify(item), 201
    except sqlite3.Error as e:
        return jsonify({'error': str(e)}), 500

@api_bp.route('/api/records/<int:person_id>/<int:record_id>', methods=['PUT'])
def record_update(person_id: int, record_id: int):
    data = request.get_json(force=True) or {}
    date = data.get('date'); quantity = data.get('quantity'); type_field = data.get('type'); progress = data.get('progress'); notes = data.get('notes')
    if not date or quantity is None or type_field is None or progress is None:
        return jsonify({'error': '请填写所有必填字段'}), 400
    table=f'work_records_{person_id}'
    import sqlite3
    try:
        with get_wr_db() as conn:
            c=conn.cursor()
            c.execute(f'UPDATE {table} SET date=?, quantity=?, type=?, progress=?, notes=?, updated_at=CURRENT_TIMESTAMP WHERE id=?', (date, int(quantity), str(type_field), int(progress), notes, record_id))
            conn.commit()
            if c.rowcount == 0:
                return jsonify({'error': '未找到记录'}), 404
            c.execute(f'SELECT * FROM {table} WHERE id=?', (record_id,))
            cols=[d[0] for d in c.description]; row=c.fetchone(); item={}
            if row:
                for i,k in enumerate(cols): item[k]=row[i]
            return jsonify(item)
    except sqlite3.Error as e:
        return jsonify({'error': str(e)}), 500

@api_bp.route('/api/records/<int:person_id>/<int:record_id>', methods=['DELETE'])
def record_delete(person_id: int, record_id: int):
    table=f'work_records_{person_id}'
    import sqlite3
    try:
        with get_wr_db() as conn:
            c=conn.cursor(); c.execute(f'DELETE FROM {table} WHERE id=?', (record_id,)); conn.commit()
            if c.rowcount == 0:
                return jsonify({'error': '未找到记录'}), 404
        return jsonify({'success': True})
    except sqlite3.Error as e:
        return jsonify({'error': str(e)}), 500
